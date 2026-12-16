// API de www.alertamesh.cl (función de Vercel). La empaqueta scripts/build_vercel.py.
// Reutiliza los routers de api/ y deja fuera lo que no corresponde al sitio público:
// el login con Kimi, el registro inicial y todo lo que necesita el almacenamiento de Kimi.
import "./env";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createContext } from "../api/context";
import { adminQuery, authedQuery, createRouter, publicQuery } from "../api/middleware";
import { authRouter } from "../api/auth-router";
import { emailAuthRouter } from "../api/email-auth-router";
import { operationsRouter } from "../api/operations-router";
import { mapRouter } from "../api/map-router";
import { meshRoutes } from "../api/routes/mesh";
import { simulationSchema } from "@contracts/simulation";

declare const __ALERTAMESH_APK__: { name: string; size: number; sha256: string } | null;
const apk = __ALERTAMESH_APK__;

// Sin almacenamiento de archivos, la única versión publicada es el APK que va en el sitio.
const published = !apk ? [] : [{
  id: 1,
  artifactType: "apk" as const,
  version: "Beta",
  versionCode: 1,
  channel: "beta" as const,
  fileName: apk.name,
  size: apk.size,
  sha256: apk.sha256,
  minAndroid: null,
  architecture: "arm64-v8a · armeabi-v7a · x86_64",
  targetPlatform: "Android",
  protocolSupport: "Meshtastic por Bluetooth",
  notes: "Versión de prueba. Necesita un nodo WisBlock RAK4630 vinculado por Bluetooth. " +
    "Los SOS del modo demostración son simulados y no le llegan a nadie.",
  downloads: 0,
  published: true,
  publishedAt: new Date("2026-12-04T12:00:00-03:00"),
  createdAt: new Date("2026-12-04T12:00:00-03:00"),
}];

function unavailable(message: string): never {
  throw new TRPCError({ code: "PRECONDITION_FAILED", message });
}
const NO_FILES = "La gestión de archivos todavía no está disponible en la web.";
const byId = z.object({ id: z.number().int().positive() });
function download(id: number) {
  const row = published.find(release => release.id === id);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "La versión no está publicada." });
  return { url: "/descarga/apk", fileName: row.fileName, sha256: row.sha256 };
}

const { status, login } = emailAuthRouter._def.procedures;

const router = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  auth: authRouter,
  emailAuth: createRouter({ status, login }),
  operations: operationsRouter,
  map: mapRouter,
  releases: createRouter({
    publicList: publicQuery.query(() => published),
    listAll: adminQuery.query(() => published),
    download: publicQuery.input(byId).mutation(({ input }) => download(input.id)),
    adminDownload: adminQuery.input(byId).query(({ input }) => download(input.id)),
    setPublished: adminQuery
      .input(byId.extend({ published: z.boolean() }))
      .mutation((): { ok: boolean } => unavailable(NO_FILES)),
    remove: adminQuery.input(byId).mutation((): { ok: boolean } => unavailable(NO_FILES)),
  }),
  simulation: createRouter({
    get: authedQuery.query(() => ({ scenario: { nodes: [] } })),
    save: authedQuery
      .input(simulationSchema)
      .mutation((): { ok: boolean } =>
        unavailable("Guardar escenarios todavía no está disponible en la web. Puedes exportarlos.")),
    clear: authedQuery.mutation(() => ({ ok: true })),
  }),
});

const app = new Hono();

app.use("*", async (c, next) => {
  // Las acciones con sesión solo se aceptan desde el propio sitio.
  const origin = c.req.header("origin");
  if (c.req.path.startsWith("/api/trpc/") && origin && !["GET", "HEAD"].includes(c.req.method)) {
    let host = "";
    try { host = new URL(origin).host; } catch { /* origen ilegible: se rechaza */ }
    if (host !== (c.req.header("x-forwarded-host") ?? c.req.header("host")))
      return c.json({ error: "Origen no permitido." }, 403);
  }
  await next();
});

app.use("/api/trpc/*", bodyLimit({ maxSize: 1024 * 1024 }));
app.all("/api/trpc/*", c =>
  fetchRequestHandler({ endpoint: "/api/trpc", req: c.req.raw, router, createContext })
);
app.post("/api/log", c => c.body(null, 204));
app.route("/api/mesh", meshRoutes);
app.all("/api/*", c => c.json({ error: "Not Found" }, 404));
app.onError((err, c) => {
  console.error("Error no controlado", c.req.method, c.req.path, err);
  return c.json({ error: "Internal Server Error" }, 500);
});

async function handler(request: Request): Promise<Response> {
  const original = await app.fetch(request);
  const response = new Response(original.body, original);
  const cookies = response.headers.getSetCookie();
  response.headers.delete("set-cookie");
  for (const value of cookies)
    response.headers.append("set-cookie", value.replace(/SameSite=None/i, "SameSite=Lax"));
  response.headers.set("cache-control", "no-store");
  return response;
}
export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE, handler as HEAD, handler as OPTIONS };
