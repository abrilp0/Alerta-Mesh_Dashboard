// Versiones de APK y firmware en Vercel. Los archivos van a Vercel Blob y su registro a la base.
//
// Una función de Vercel no recibe más de 4,5 MB, así que el navegador sube el archivo directo a Blob:
//   1. POST /api/releases-blob/check     revisa los datos antes de transferir nada
//   2. POST /api/releases-blob           entrega al navegador un permiso de subida (solo admin)
//   3. POST /api/releases-blob/finalize  descarga el archivo subido, lo valida, calcula su SHA-256
//                                        y lo registra; si no es válido lo borra
import { createHash } from "node:crypto";
import { Hono } from "hono";
import type { Context } from "hono";
import { desc, eq, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { del } from "@vercel/blob";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { authenticateRequest } from "../api/kimi/auth";
import { getDb } from "../api/queries/connection";
import { adminQuery, createRouter, publicQuery } from "../api/middleware";
import { firmwareValidationError, hasValidApkContainer } from "../api/routes/releases";
import { auditLogs, releases, type Release } from "@db/schema";

declare const __ALERTAMESH_APK__: { name: string; size: number; sha256: string } | null;
const siteApk = __ALERTAMESH_APK__;

const MAX_BYTES = 100 * 1024 * 1024;
const CONTENT_TYPES = { apk: "application/vnd.android.package-archive", firmware: "application/octet-stream" };
const EXTENSIONS = { apk: [".apk"], firmware: [".bin", ".uf2", ".hex", ".zip"] };

// ---------- APK incluido en el sitio ----------
// Se muestra (con id 0) mientras no haya ningún APK publicado desde la consola.

const SITE_ID = 0;
const siteRelease = !siteApk ? null : {
  id: SITE_ID,
  artifactType: "apk" as const,
  version: "Beta",
  versionCode: 0,
  channel: "beta" as const,
  fileName: siteApk.name,
  storageKey: "/descarga/AlertaMesh.apk",
  size: siteApk.size,
  sha256: siteApk.sha256,
  minAndroid: null,
  architecture: "arm64-v8a · armeabi-v7a · x86_64",
  targetPlatform: "Android",
  protocolSupport: "Meshtastic por Bluetooth",
  notes: "Versión de prueba incluida en el sitio. Necesita un nodo WisBlock RAK4630 vinculado por Bluetooth. " +
    "Los SOS del modo demostración son simulados y no le llegan a nadie. Deja de mostrarse al publicar un APK desde la consola.",
  downloads: 0,
  published: true,
  uploadedBy: 0,
  publishedAt: new Date("2026-12-04T12:00:00-03:00"),
  createdAt: new Date("2026-12-04T12:00:00-03:00"),
};

async function withSiteApk(rows: Release[]) {
  const hasPublishedApk = rows.some(row => row.artifactType === "apk" && row.published);
  return siteRelease && !hasPublishedApk ? [...rows, siteRelease] : rows;
}

function latestPublishedApk() {
  return getDb().query.releases.findFirst({
    where: (r, { and }) => and(eq(r.artifactType, "apk"), eq(r.published, true)),
    orderBy: desc(releases.versionCode),
  });
}

// ---------- tRPC ----------

const byId = z.object({ id: z.number().int().nonnegative() });
const SITE_FIXED = "Es el APK incluido en el sitio: deja de mostrarse solo cuando publiques un APK desde la consola.";

async function findRelease(id: number) {
  const row = await getDb().query.releases.findFirst({ where: eq(releases.id, id) });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "La versión no existe." });
  return row;
}

function audit(actorUserId: number, action: string, row: { id: number; version: string }, detail?: string) {
  return getDb().insert(auditLogs).values({
    actorUserId, action, entity: "release", entityId: row.id.toString(), detail: detail ?? row.version,
  });
}

export const releasesRouter = createRouter({
  publicList: publicQuery.query(async () => {
    const rows = await getDb().select().from(releases)
      .where(eq(releases.published, true)).orderBy(desc(releases.versionCode));
    return (await withSiteApk(rows)).map(({ storageKey: _key, uploadedBy: _by, ...row }) => row);
  }),

  listAll: adminQuery.query(async () =>
    withSiteApk(await getDb().select().from(releases).orderBy(desc(releases.versionCode)))),

  download: publicQuery.input(byId).mutation(async ({ input }) => {
    if (input.id === SITE_ID && siteRelease)
      return { url: "/descarga/AlertaMesh.apk", fileName: siteRelease.fileName, sha256: siteRelease.sha256 };
    const row = await getDb().query.releases.findFirst({ where: eq(releases.id, input.id) });
    if (!row || !row.published)
      throw new TRPCError({ code: "NOT_FOUND", message: "La versión no está publicada." });
    return { url: `/api/releases-download/${row.id}`, fileName: row.fileName, sha256: row.sha256 };
  }),

  adminDownload: adminQuery.input(byId).query(async ({ input }) => {
    if (input.id === SITE_ID && siteRelease)
      return { url: "/descarga/AlertaMesh.apk", fileName: siteRelease.fileName, sha256: siteRelease.sha256 };
    const row = await findRelease(input.id);
    return { url: `/api/releases-download/${row.id}/admin`, fileName: row.fileName, sha256: row.sha256 };
  }),

  setPublished: adminQuery
    .input(byId.extend({ published: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      if (input.id === SITE_ID) throw new TRPCError({ code: "PRECONDITION_FAILED", message: SITE_FIXED });
      const row = await findRelease(input.id);
      await getDb().update(releases)
        .set({ published: input.published, publishedAt: input.published ? new Date() : row.publishedAt })
        .where(eq(releases.id, row.id));
      await audit(ctx.user.id, input.published ? "publish" : "unpublish", row);
      return { ok: true };
    }),

  remove: adminQuery.input(byId).mutation(async ({ ctx, input }) => {
    if (input.id === SITE_ID) throw new TRPCError({ code: "PRECONDITION_FAILED", message: SITE_FIXED });
    const row = await findRelease(input.id);
    await del(row.storageKey);
    await getDb().delete(releases).where(eq(releases.id, row.id));
    await audit(ctx.user.id, "delete", row);
    return { ok: true };
  }),
});

// ---------- Datos del formulario de subida ----------

const metaSchema = z.object({
  artifactType: z.enum(["apk", "firmware"]).catch("apk"),
  fileName: z.string().trim().min(1).max(255),
  size: z.number().int().positive(),
  version: z.string().trim().regex(/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/, "Usa una versión semántica, por ejemplo 2.1.0."),
  versionCode: z.coerce.number().int("versionCode debe ser un entero positivo.").positive("versionCode debe ser un entero positivo."),
  channel: z.enum(["stable", "beta"]).catch("stable"),
  minAndroid: z.string().trim().max(60).optional(),
  architecture: z.string().trim().max(100).optional(),
  targetPlatform: z.string().trim().max(120).optional(),
  protocolSupport: z.string().trim().max(180).optional(),
  notes: z.string().trim().min(10, "Describe los cambios principales de esta versión.").max(5000),
  publish: z.string().optional(),
});
type Meta = z.infer<typeof metaSchema>;

class UploadError extends Error {
  constructor(message: string, readonly status: 400 | 401 | 403 | 409 = 400) { super(message); }
}

async function requireAdmin(headers: Headers) {
  let user;
  try {
    user = await authenticateRequest(headers);
  } catch {
    throw new UploadError("Debes iniciar sesión nuevamente.", 401);
  }
  if (user.role !== "admin") throw new UploadError("Solo el administrador puede publicar archivos.", 403);
  return user;
}

function extensionOf(name: string) {
  return name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
}

async function checkMeta(raw: unknown): Promise<Meta> {
  const parsed = metaSchema.safeParse(raw);
  if (!parsed.success) throw new UploadError(parsed.error.issues[0]?.message ?? "Datos incompletos.");
  const meta = parsed.data;
  if (!EXTENSIONS[meta.artifactType].includes(extensionOf(meta.fileName)))
    throw new UploadError(meta.artifactType === "apk"
      ? "El archivo debe tener extensión .apk."
      : "El firmware debe tener extensión .bin, .uf2, .hex o .zip.");
  if (meta.size > MAX_BYTES) throw new UploadError("El archivo supera el límite de 100 MB.");
  const duplicate = await getDb().query.releases.findFirst({
    where: or(eq(releases.version, meta.version), eq(releases.versionCode, meta.versionCode)),
  });
  if (duplicate) throw new UploadError("La versión o versionCode ya fue registrada.", 409);
  return meta;
}

function fail(c: Context, error: unknown) {
  if (error instanceof UploadError) return c.json({ error: error.message }, error.status);
  throw error;
}

// ---------- Rutas HTTP ----------

export const releaseBlobRoutes = new Hono();

releaseBlobRoutes.post("/check", async c => {
  try {
    await requireAdmin(c.req.raw.headers);
    await checkMeta(await c.req.json());
    return c.json({ ok: true });
  } catch (error) {
    return fail(c, error);
  }
});

releaseBlobRoutes.post("/", async c => {
  try {
    const body = (await c.req.json()) as HandleUploadBody;
    const result = await handleUpload({
      body,
      request: c.req.raw,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const user = await requireAdmin(c.req.raw.headers);
        const meta = await checkMeta(JSON.parse(clientPayload ?? "{}"));
        if (!pathname.startsWith(`${meta.artifactType}/`) || extensionOf(pathname) !== extensionOf(meta.fileName))
          throw new UploadError("La ruta del archivo no coincide con sus datos.");
        return {
          allowedContentTypes: [CONTENT_TYPES[meta.artifactType]],
          maximumSizeInBytes: MAX_BYTES,
          addRandomSuffix: true,
          validUntil: Date.now() + 30 * 60 * 1000,
          tokenPayload: String(user.id),
        };
      },
    });
    return c.json(result);
  } catch (error) {
    if (error instanceof UploadError) return fail(c, error);
    console.error("No se pudo autorizar la subida", error);
    return c.json({ error: "No se pudo autorizar la subida." }, 400);
  }
});

releaseBlobRoutes.post("/finalize", async c => {
  let url = "";
  let keep = false;
  try {
    const user = await requireAdmin(c.req.raw.headers);
    const body = await c.req.json();
    url = typeof body?.url === "string" ? body.url : "";
    const parsedUrl = URL.canParse(url) ? new URL(url) : null;
    if (!parsedUrl || parsedUrl.protocol !== "https:" || !parsedUrl.hostname.endsWith(".public.blob.vercel-storage.com")) {
      url = "";
      throw new UploadError("La dirección del archivo subido no es válida.");
    }
    const meta = await checkMeta(body);

    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new UploadError("No se encontró el archivo subido. Vuelve a intentarlo.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== meta.size || bytes.length > MAX_BYTES)
      throw new UploadError("El archivo almacenado no coincide con el que se seleccionó. Vuelve a intentarlo.");
    if (meta.artifactType === "apk" && !hasValidApkContainer(bytes))
      throw new UploadError("El archivo no contiene una estructura APK/ZIP completa con AndroidManifest.xml y classes.dex.");
    if (meta.artifactType === "firmware") {
      const problem = firmwareValidationError(bytes, extensionOf(meta.fileName));
      if (problem) throw new UploadError(problem);
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const isApk = meta.artifactType === "apk";
    const publish = meta.publish === "true";

    await getDb().insert(releases).values({
      artifactType: meta.artifactType,
      version: meta.version,
      versionCode: meta.versionCode,
      channel: meta.channel,
      fileName: meta.fileName,
      storageKey: url,
      size: bytes.length,
      sha256,
      minAndroid: isApk ? meta.minAndroid || null : null,
      architecture: meta.architecture || (isApk ? "arm64-v8a" : "nRF52840"),
      targetPlatform: meta.targetPlatform || (isApk ? null : "WisBlock RAK4631"),
      protocolSupport: meta.protocolSupport || null,
      notes: meta.notes,
      published: publish,
      publishedAt: publish ? new Date() : null,
      uploadedBy: user.id,
    });
    keep = true;
    const created = await getDb().query.releases.findFirst({ where: eq(releases.storageKey, url) });
    if (created) await audit(user.id, "upload", created, `${meta.version} · ${bytes.length} bytes · SHA256 ${sha256}`);
    return c.json({ id: created?.id, version: meta.version, sha256, published: publish });
  } catch (error) {
    if (error instanceof UploadError) return fail(c, error);
    console.error("No se pudo registrar la versión", error);
    return c.json({ error: "No se pudo registrar la versión. Vuelve a intentarlo." }, 500);
  } finally {
    if (url && !keep) await del(url).catch(() => undefined);
  }
});

// Descargas: cuentan la descarga y redirigen al archivo en Blob.
export const releaseDownloadRoutes = new Hono();

async function serveRelease(c: Context, adminOnly: boolean) {
  const id = Number.parseInt(c.req.param("id") ?? "", 10);
  if (!Number.isInteger(id) || id < 1) return c.json({ error: "Identificador de versión inválido." }, 400);
  if (adminOnly) {
    try {
      await requireAdmin(c.req.raw.headers);
    } catch (error) {
      return fail(c, error);
    }
  }
  const row = await getDb().query.releases.findFirst({ where: eq(releases.id, id) });
  if (!row || (!adminOnly && !row.published)) return c.json({ error: "La versión no está disponible." }, 404);
  if (!adminOnly)
    await getDb().update(releases).set({ downloads: row.downloads + 1 }).where(eq(releases.id, row.id));
  return c.redirect(`${row.storageKey}?download=1`, 302);
}

releaseDownloadRoutes.get("/:id/admin", c => serveRelease(c, true));
releaseDownloadRoutes.get("/:id", c => serveRelease(c, false));

// /descarga/apk y /api/app-info: lo que usan la página /app y los enlaces directos.
export async function latestApkRedirect(c: Context) {
  const row = await latestPublishedApk();
  if (row) {
    await getDb().update(releases).set({ downloads: row.downloads + 1 }).where(eq(releases.id, row.id));
    return c.redirect(`${row.storageKey}?download=1`, 302);
  }
  if (siteApk) return c.redirect("/descarga/AlertaMesh.apk", 302);
  return c.json({ error: "Todavía no hay una app publicada." }, 404);
}

export async function appInfo(c: Context) {
  const row = await latestPublishedApk();
  if (row) return c.json({ version: row.version, apk: { name: row.fileName, size: row.size, sha256: row.sha256 }, zip: null });
  return c.json({ version: "", apk: siteApk, zip: null });
}
