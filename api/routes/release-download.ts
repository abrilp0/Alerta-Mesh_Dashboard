import { Hono } from "hono";
import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { authenticateRequest } from "../kimi/auth";
import { storage } from "../lib/storage";
import { getDb } from "../queries/connection";
import { releases } from "@db/schema";

export const releaseDownloadRoutes = new Hono();

function safeFileName(fileName: string) {
  return fileName.replace(/[^\w.áéíóúÁÉÍÓÚñÑ()-]+/g, "_").replace(/"/g, "");
}

function releaseMime(fileName: string, artifactType: "apk" | "firmware") {
  if (artifactType === "apk") return "application/vnd.android.package-archive";
  const extension = fileName.toLowerCase().split(".").pop();
  if (extension === "zip") return "application/zip";
  if (extension === "hex") return "text/plain; charset=utf-8";
  return "application/octet-stream";
}

async function serveRelease(c: Context, adminOnly: boolean) {
  const id = Number.parseInt(c.req.param("id") ?? "", 10);
  if (!Number.isInteger(id) || id < 1) {
    return c.json({ error: "Identificador de versión inválido." }, 400);
  }

  if (adminOnly) {
    let user;
    try {
      user = await authenticateRequest(c.req.raw.headers);
    } catch {
      return c.json({ error: "Debes iniciar sesión nuevamente." }, 401);
    }
    if (user.role !== "admin") {
      return c.json({ error: "Solo el administrador puede revisar borradores." }, 403);
    }
  }

  const row = await getDb().query.releases.findFirst({
    where: eq(releases.id, id),
  });
  if (!row || (!adminOnly && !row.published)) {
    return c.json({ error: "La versión no está disponible." }, 404);
  }

  const bytes = await storage.readFile({ fileKey: row.storageKey });
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);

  if (!adminOnly) {
    await getDb()
      .update(releases)
      .set({ downloads: row.downloads + 1 })
      .where(eq(releases.id, row.id));
  }

  const fallbackName = safeFileName(row.fileName);
  return c.body(buffer, 200, {
    "Content-Type": releaseMime(row.fileName, row.artifactType),
    "Content-Length": String(bytes.byteLength),
    "Content-Disposition": `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Release-SHA256": row.sha256,
  });
}

releaseDownloadRoutes.get("/:id/admin", c => serveRelease(c, true));
releaseDownloadRoutes.get("/:id", c => serveRelease(c, false));
