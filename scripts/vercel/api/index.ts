// API de www.alertamesh.cl (función de Vercel). La empaqueta scripts/build_vercel.py.
// Reutiliza los routers de api/ y deja fuera lo que no corresponde al sitio público:
// el login con Kimi, el registro inicial y el almacenamiento de Kimi. Los APK y el firmware
// se guardan en Vercel Blob (ver releases.ts).
import "./env";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { TRPCError } from "@trpc/server";
import { createContext } from "../api/context";
import { authedQuery, createRouter, publicQuery } from "../api/middleware";
import { authRouter } from "../api/auth-router";
import { emailAuthRouter } from "../api/email-auth-router";
import { operationsRouter } from "../api/operations-router";
import { mapRouter } from "../api/map-router";
import { meshRoutes } from "../api/routes/mesh";
import { simulationSchema } from "@contracts/simulation";
import { appInfo, latestApkRedirect, releaseBlobRoutes, releaseDownloadRoutes, releasesRouter } from "./releases";

function unavailable(message: string): never {
  throw new TRPCError({ code: "PRECONDITION_FAILED", message });
}

const { status, login } = emailAuthRouter._def.procedures;

const router = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  auth: authRouter,
  emailAuth: createRouter({ status, login }),
  operations: operationsRouter,
  map: mapRouter,
  releases: releasesRouter,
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
  if (origin && !["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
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
app.route("/api/releases-blob", releaseBlobRoutes);
app.route("/api/releases-download", releaseDownloadRoutes);
app.get("/descarga/apk", latestApkRedirect);
app.get("/api/app-info", appInfo);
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
