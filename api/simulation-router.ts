import { createRouter, authedQuery } from "./middleware";
import { storage } from "./lib/storage";
import {
  simulationSchema,
  type SimulationScenario,
} from "@contracts/simulation";

function scenarioPrefix(userId: number) {
  return `simulaciones/usuario-${userId}/`;
}

async function latestScenarioKey(userId: number) {
  const listed = await storage.listFiles({
    prefix: scenarioPrefix(userId),
    delimiter: "",
    maxKeys: 100,
  });
  return [...listed.objects].sort((a, b) => {
    const aTime = a.lastModified ? new Date(a.lastModified).getTime() : 0;
    const bTime = b.lastModified ? new Date(b.lastModified).getTime() : 0;
    return bTime - aTime;
  })[0]?.key;
}

async function readScenario(userId: number): Promise<SimulationScenario> {
  const key = await latestScenarioKey(userId);
  if (!key) return { nodes: [] };
  const bytes = await storage.readFile({ fileKey: key });
  const parsed = JSON.parse(Buffer.from(bytes).toString("utf8"));
  return simulationSchema.parse(parsed);
}

export const simulationRouter = createRouter({
  get: authedQuery.query(async ({ ctx }) => ({
    scenario: await readScenario(ctx.user.id),
  })),

  save: authedQuery
    .input(simulationSchema)
    .mutation(async ({ ctx, input }) => {
      const saved = await storage.uploadFile({
        fileContent: new TextEncoder().encode(JSON.stringify(input)),
        fileName: `${scenarioPrefix(ctx.user.id)}escenario.json`,
        contentType: "application/json",
      });
      if (!(await storage.fileExists({ fileKey: saved.key })))
        throw new Error("No fue posible confirmar el escenario guardado.");
      const listed = await storage.listFiles({
        prefix: scenarioPrefix(ctx.user.id),
        delimiter: "",
        maxKeys: 100,
      });
      const obsolete = listed.objects
        .map(object => object.key)
        .filter(key => key !== saved.key);
      if (obsolete.length) await storage.deleteFiles({ fileKeys: obsolete });
      return { ok: true, savedAt: new Date(), nodes: input.nodes.length };
    }),

  clear: authedQuery.mutation(async ({ ctx }) => {
    const listed = await storage.listFiles({
      prefix: scenarioPrefix(ctx.user.id),
      delimiter: "",
      maxKeys: 100,
    });
    const keys = listed.objects.map(object => object.key);
    if (keys.length) await storage.deleteFiles({ fileKeys: keys });
    return { ok: true };
  }),
});
