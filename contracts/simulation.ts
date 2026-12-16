import { z } from "zod";

export const simulationNodeSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  kind: z.enum(["base", "repeater", "point", "mobile"]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  rangeMeters: z.number().int().min(50).max(50_000),
});

export const simulationSchema = z.object({
  nodes: z.array(simulationNodeSchema).max(150),
});

export type SimulationNode = z.infer<typeof simulationNodeSchema>;
export type SimulationScenario = z.infer<typeof simulationSchema>;
