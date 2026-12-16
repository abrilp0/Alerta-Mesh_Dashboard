import { createHash } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { eq } from "drizzle-orm";
import { authenticateRequest } from "../kimi/auth";
import { storage, StorageError } from "../lib/storage";
import { getDb } from "../queries/connection";
import { auditLogs, mapDatasets } from "@db/schema";
import { createMapTemplate, parseMapWorkbook } from "../map-excel";

export const mapImportRoutes = new Hono();

mapImportRoutes.get("/template", () => {
  const bytes = createMapTemplate();
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": "attachment; filename=Plantilla_mapa_Alerta_Mesh.xlsx",
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

mapImportRoutes.post(
  "/",
  async (c, next) => {
    const contentLength = Number(c.req.header("content-length") ?? 0);
    if (!contentLength)
      return c.json({ error: "Selecciona un archivo Excel." }, 400);
    if (contentLength > 6 * 1024 * 1024)
      return c.json({ error: "El libro supera el límite de 5 MB." }, 413);
    return bodyLimit({
      maxSize: 6 * 1024 * 1024,
      onError: context => context.json({ error: "El libro supera el límite de 5 MB." }, 413),
    })(c, next);
  },
  async c => {
    let user;
    try {
      user = await authenticateRequest(c.req.raw.headers);
    } catch {
      return c.json({ error: "Debes iniciar sesión para actualizar el mapa." }, 401);
    }
    if (user.role !== "admin")
      return c.json({ error: "Solo el administrador puede actualizar el mapa público." }, 403);

    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) return c.json({ error: "Selecciona un archivo Excel." }, 400);
    const extension = file.name.toLowerCase().match(/\.(xlsx|xls)$/)?.[0];
    if (!extension) return c.json({ error: "El archivo debe tener extensión .xlsx o .xls." }, 400);
    if (file.size <= 0 || file.size > 5 * 1024 * 1024)
      return c.json({ error: "El libro debe pesar entre 1 byte y 5 MB." }, 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    let data;
    try {
      data = parseMapWorkbook(bytes, file.name);
    } catch (error) {
      return c.json({
        error: error instanceof Error ? error.message : "El libro no es válido.",
      }, 400);
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const metadata = {
      sourceType: "excel" as const,
      sourceFileName: file.name,
      importedAt: null,
      rowCount: data.features.length,
      sha256,
    };
    const confirm = body.action === "publish";
    if (!confirm) return c.json({ data, metadata, preview: true });

    const safeName = file.name.replace(/[^\w.áéíóúÁÉÍÓÚñÑ()-]+/g, "_").slice(-180);
    let savedKey: string | null = null;
    try {
      const saved = await storage.uploadFile({
        fileContent: bytes,
        fileName: `mapas/${Date.now()}-${safeName}`,
        contentType: extension === ".xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/vnd.ms-excel",
      });
      savedKey = saved.key;
      const head = await storage.headFile({ fileKey: saved.key });
      if (head.size !== bytes.length)
        throw new Error("El tamaño del libro almacenado no coincide con el archivo validado.");

      const db = getDb();
      const created = await db.transaction(async tx => {
        await tx.update(mapDatasets).set({ active: false }).where(eq(mapDatasets.active, true));
        await tx.insert(mapDatasets).values({
          name: data.name.slice(0, 180),
          sourceFileName: file.name.slice(0, 255),
          storageKey: saved.key,
          sha256,
          rowCount: data.features.length,
          payload: data,
          active: true,
          uploadedBy: user.id,
        });
        const row = await tx.query.mapDatasets.findFirst({
          where: eq(mapDatasets.storageKey, saved.key),
        });
        if (!row) throw new Error("No fue posible confirmar el nuevo conjunto cartográfico.");
        await tx.insert(auditLogs).values({
          actorUserId: user.id,
          action: "import_excel",
          entity: "map_dataset",
          entityId: row.id.toString(),
          detail: `${file.name} · ${data.features.length} geometrías · SHA256 ${sha256}`,
        });
        return row;
      });
      return c.json({
        data,
        metadata: { ...metadata, importedAt: created.createdAt },
        preview: false,
      }, 201);
    } catch (error) {
      if (savedKey) await storage.deleteFile({ fileKey: savedKey }).catch(() => false);
      const message = error instanceof StorageError
        ? error.code === "STORAGE_QUOTA_EXCEEDED"
          ? "La cuota de almacenamiento está agotada. Libera espacio antes de reintentar."
          : error.retryable
            ? "El almacenamiento no respondió a tiempo; el mapa anterior sigue activo."
            : "El almacenamiento rechazó el libro; el mapa anterior sigue activo."
        : error instanceof Error
          ? `${error.message} El mapa anterior sigue activo.`
          : "No fue posible publicar la actualización; el mapa anterior sigue activo.";
      return c.json({ error: message }, 500);
    }
  }
);
