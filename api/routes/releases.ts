import { createHash, randomUUID } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { or, eq } from "drizzle-orm";
import { authenticateRequest } from "../kimi/auth";
import { storage, StorageError } from "../lib/storage";
import { getDb } from "../queries/connection";
import { auditLogs, releases } from "@db/schema";

export const releaseUploadRoutes = new Hono();

type PendingRelease = {
  bytes: Uint8Array;
  originalName: string;
  transportName: string;
  artifactType: "apk" | "firmware";
  version: string;
  versionCode: number;
  channel: "stable" | "beta";
  minAndroid: string | null;
  architecture: string;
  targetPlatform: string | null;
  protocolSupport: string | null;
  notes: string;
  publish: boolean;
  sha256: string;
};

type UploadJob = {
  id: string;
  ownerId: number;
  status: "queued" | "processing" | "complete" | "error";
  createdAt: number;
  updatedAt: number;
  input: PendingRelease;
  result?: { id: number; version: string; sha256: string; published: boolean };
  error?: string;
};

// Solo conserva el estado temporal de la transferencia. La APK y su registro
// definitivo siguen en almacenamiento de objetos y base de datos, respectivamente.
const uploadJobs = new Map<string, UploadJob>();
const FINISHED_JOB_TTL_MS = 30 * 60 * 1000;

function pruneUploadJobs() {
  const cutoff = Date.now() - FINISHED_JOB_TTL_MS;
  for (const [id, job] of uploadJobs) {
    if (
      (job.status === "complete" || job.status === "error") &&
      job.updatedAt < cutoff
    )
      uploadJobs.delete(id);
  }
}

function hasValidZipContainer(bytes: Uint8Array) {
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  const buffer = Buffer.from(bytes);
  const earliest = Math.max(0, buffer.length - 65_557);
  for (let offset = buffer.length - 22; offset >= earliest; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== 0x06054b50) continue;
    const commentLength = buffer.readUInt16LE(offset + 20);
    const entries = buffer.readUInt16LE(offset + 10);
    if (offset + 22 + commentLength === buffer.length && entries > 0) return true;
  }
  return false;
}

export function hasValidApkContainer(bytes: Uint8Array) {
  const buffer = Buffer.from(bytes);
  return (
    hasValidZipContainer(bytes) &&
    buffer.includes("AndroidManifest.xml") &&
    buffer.includes("classes.dex")
  );
}

export function firmwareValidationError(bytes: Uint8Array, extension: string) {
  if (extension === ".zip" && !hasValidZipContainer(bytes))
    return "El paquete de firmware no contiene una estructura ZIP completa.";
  if (extension === ".uf2") {
    const buffer = Buffer.from(bytes);
    if (
      bytes.length < 512 ||
      bytes.length % 512 !== 0 ||
      buffer.readUInt32LE(0) !== 0x0a324655 ||
      buffer.readUInt32LE(4) !== 0x9e5d5157
    )
      return "El firmware UF2 no tiene bloques de 512 bytes ni la firma UF2 esperada.";
  }
  if (extension === ".hex") {
    const text = Buffer.from(bytes).toString("ascii").trim();
    if (!text.startsWith(":") || !/^:[0-9A-Fa-f]{10,}/.test(text))
      return "El firmware HEX no tiene el formato Intel HEX esperado.";
  }
  return null;
}

function storageErrorMessage(error: StorageError, artifactLabel: string) {
  if (error.code === "STORAGE_REVIEW_REJECTED")
    return "El almacenamiento rechazó el archivo durante la revisión de contenido.";
  if (error.code === "STORAGE_FILE_TOO_LARGE")
    return "El almacenamiento rechazó el archivo por superar su límite de tamaño.";
  if (error.code === "STORAGE_QUOTA_EXCEEDED")
    return "La cuota de almacenamiento está agotada. Libera espacio antes de reintentar.";
  if (error.retryable)
    return "El almacenamiento no respondió a tiempo. No se confirmó una nueva versión; espera unos segundos y vuelve a intentarlo.";
  return `No fue posible almacenar ${artifactLabel}. Revisa el archivo y vuelve a intentarlo.`;
}

async function processReleaseUpload(job: UploadJob) {
  let savedKey: string | null = null;
  let persisted = false;
  const artifactLabel = job.input.artifactType === "apk" ? "la APK" : "el firmware";
  try {
    job.status = "processing";
    job.updatedAt = Date.now();
    const input = job.input;
    // Revisa duplicados nuevamente para cerrar la carrera entre dos cargas
    // aceptadas antes de que cualquiera terminara su registro.
    const duplicate = await getDb().query.releases.findFirst({
      where: or(
        eq(releases.version, input.version),
        eq(releases.versionCode, input.versionCode)
      ),
    });
    if (duplicate)
      throw new Error("La versión o versionCode ya fue registrada.");

    const saved = await storage.uploadFile({
      fileContent: input.bytes,
      fileName: `${input.artifactType}/${input.version}-${Date.now()}-${input.transportName}.zip`,
      contentType: "application/zip",
    });
    savedKey = saved.key;
    const head = await storage.headFile({ fileKey: saved.key });
    if (head.size !== input.bytes.length)
      throw new Error(
        "El tamaño almacenado no coincide con el archivo validado."
      );

    await getDb()
      .insert(releases)
      .values({
        artifactType: input.artifactType,
        version: input.version,
        versionCode: input.versionCode,
        channel: input.channel,
        fileName: input.originalName.slice(0, 255),
        storageKey: saved.key,
        size: input.bytes.length,
        sha256: input.sha256,
        minAndroid: input.minAndroid,
        architecture: input.architecture,
        targetPlatform: input.targetPlatform,
        protocolSupport: input.protocolSupport,
        notes: input.notes,
        published: input.publish,
        publishedAt: input.publish ? new Date() : null,
        uploadedBy: job.ownerId,
      });
    const created = await getDb().query.releases.findFirst({
      where: eq(releases.storageKey, saved.key),
    });
    if (!created)
      throw new Error(`No fue posible confirmar el registro de ${artifactLabel}.`);
    persisted = true;
    await getDb()
      .insert(auditLogs)
      .values({
        actorUserId: job.ownerId,
        action: "upload",
        entity: "release",
        entityId: created.id.toString(),
        detail: `${input.version} · ${input.bytes.length} bytes · SHA256 ${input.sha256}`,
      });
    job.status = "complete";
    job.result = {
      id: created.id,
      version: input.version,
      sha256: input.sha256,
      published: input.publish,
    };
  } catch (error) {
    if (savedKey && !persisted)
      await storage.deleteFile({ fileKey: savedKey }).catch(() => false);
    job.status = "error";
    job.error =
      error instanceof StorageError
        ? storageErrorMessage(error, artifactLabel)
        : error instanceof Error
          ? error.message
          : `No fue posible completar la carga de ${artifactLabel}.`;
  } finally {
    // Libera el buffer de hasta 100 MB tanto al confirmar como al fallar.
    job.input.bytes = new Uint8Array();
    job.updatedAt = Date.now();
  }
}

releaseUploadRoutes.post(
  "/",
  bodyLimit({
    maxSize: 101 * 1024 * 1024,
    onError: c =>
      c.json({ error: "El archivo supera el límite de 100 MB." }, 413),
  }),
  async c => {
    let user;
    try {
      user = await authenticateRequest(c.req.raw.headers);
    } catch {
      return c.json({ error: "Debes iniciar sesión nuevamente." }, 401);
    }
    if (user.role !== "admin")
      return c.json(
        { error: "Solo el administrador puede publicar archivos." },
        403
      );

    const body = await c.req.parseBody();
    const field = (name: string) =>
      typeof body[name] === "string" ? String(body[name]).trim() : "";
    const artifactType = field("artifactType") === "firmware" ? "firmware" : "apk";
    const artifactLabel = artifactType === "apk" ? "la APK" : "el firmware";
    const file = body.file;
    if (!(file instanceof File))
      return c.json({ error: `Selecciona un archivo para ${artifactLabel}.` }, 400);
    const extension = file.name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
    const allowedExtensions = artifactType === "apk"
      ? [".apk"]
      : [".bin", ".uf2", ".hex", ".zip"];
    if (!allowedExtensions.includes(extension))
      return c.json({
        error: artifactType === "apk"
          ? "El archivo debe tener extensión .apk."
          : "El firmware debe tener extensión .bin, .uf2, .hex o .zip.",
      }, 400);
    if (file.size <= 0 || file.size > 100 * 1024 * 1024)
      return c.json({ error: `El archivo de ${artifactLabel} debe pesar entre 1 byte y 100 MB.` }, 400);

    const version = field("version");
    const versionCode = Number.parseInt(field("versionCode"), 10);
    const channel = field("channel") === "beta" ? "beta" : "stable";
    if (!/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version))
      return c.json(
        { error: "Usa una versión semántica, por ejemplo 2.1.0." },
        400
      );
    if (!Number.isInteger(versionCode) || versionCode < 1)
      return c.json({ error: "versionCode debe ser un entero positivo." }, 400);
    const notes = field("notes");
    if (notes.length < 10)
      return c.json(
        { error: "Describe los cambios principales de esta versión." },
        400
      );

    const duplicate = await getDb().query.releases.findFirst({
      where: or(
        eq(releases.version, version),
        eq(releases.versionCode, versionCode)
      ),
    });
    if (duplicate)
      return c.json(
        { error: "La versión o versionCode ya fue registrada." },
        409
      );

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (artifactType === "apk" && !hasValidApkContainer(bytes))
      return c.json(
        {
          error:
            "El archivo no contiene una estructura APK/ZIP completa con AndroidManifest.xml y classes.dex.",
        },
        400
      );
    const firmwareError = artifactType === "firmware"
      ? firmwareValidationError(bytes, extension)
      : null;
    if (firmwareError) return c.json({ error: firmwareError }, 400);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const safeName = file.name
      .replace(/[^\w.áéíóúÁÉÍÓÚñÑ()-]+/g, "_")
      .slice(-180);
    // Se conservan los bytes originales con sufijo de transporte .zip; la
    // descarga propia restaura nombre, extensión y MIME del artefacto.
    const transportName = safeName.replace(/\.[a-z0-9]+$/i, "") || "AlertaMesh";
    pruneUploadJobs();
    const now = Date.now();
    const job: UploadJob = {
      id: randomUUID(),
      ownerId: user.id,
      status: "queued",
      createdAt: now,
      updatedAt: now,
      input: {
        bytes,
        originalName: file.name,
        transportName,
        artifactType,
        version,
        versionCode,
        channel,
        minAndroid: artifactType === "apk" ? field("minAndroid") || null : null,
        architecture: field("architecture") || (artifactType === "apk" ? "arm64-v8a" : "nRF52840"),
        targetPlatform: field("targetPlatform") || (artifactType === "firmware" ? "WisBlock RAK4631" : null),
        protocolSupport: field("protocolSupport") || null,
        notes,
        publish: field("publish") === "true",
        sha256,
      },
    };
    uploadJobs.set(job.id, job);
    setImmediate(() => {
      void processReleaseUpload(job);
    });
    return c.json({ jobId: job.id, status: job.status }, 202);
  }
);

releaseUploadRoutes.get("/:jobId", async c => {
  let user;
  try {
    user = await authenticateRequest(c.req.raw.headers);
  } catch {
    return c.json({ error: "Debes iniciar sesión nuevamente." }, 401);
  }
  if (user.role !== "admin")
    return c.json(
      { error: "Solo el administrador puede consultar esta carga." },
      403
    );
  pruneUploadJobs();
  const job = uploadJobs.get(c.req.param("jobId"));
  if (!job || job.ownerId !== user.id)
    return c.json(
      {
        error:
          "El seguimiento de esta carga ya no está disponible. Revisa el historial antes de reintentar para evitar duplicados.",
      },
      404
    );
  return c.json({
    jobId: job.id,
    status: job.status,
    result: job.result,
    error: job.error,
    updatedAt: job.updatedAt,
  });
});
