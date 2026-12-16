import { authRouter } from "./auth-router";
import { createRouter, publicQuery } from "./middleware";
import { operationsRouter } from "./operations-router";
import { releasesRouter } from "./releases-router";
import { simulationRouter } from "./simulation-router";
import { mapRouter } from "./map-router";
import { emailAuthRouter } from "./email-auth-router";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  auth: authRouter,
  emailAuth: emailAuthRouter,
  operations: operationsRouter,
  releases: releasesRouter,
  simulation: simulationRouter,
  map: mapRouter,
});

export type AppRouter = typeof appRouter;
