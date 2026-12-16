import { createHash, randomBytes } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../queries/connection";
import {
  incidentEvents,
  incidents,
  meshTokens,
  messages,
  nodes,
} from "@db/schema";

export const meshRoutes = new Hono<{ Variables: { meshTokenId: number } }>();

meshRoutes.get("/health", c =>
  c.json({
    ok: true,
    service: "alerta-mesh-gateway",
    ts: new Date().toISOString(),
  })
);

meshRoutes.use("*", async (c, next) => {
  const authorization = c.req.header("authorization");
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : c.req.header("x-mesh-key");
  if (!token) return c.json({ error: "Credencial de gateway ausente." }, 401);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const row = await getDb().query.meshTokens.findFirst({
    where: and(
      eq(meshTokens.tokenHash, tokenHash),
      eq(meshTokens.active, true)
    ),
  });
  if (!row) return c.json({ error: "Credencial inválida o revocada." }, 401);
  c.set("meshTokenId", row.id);
  await getDb()
    .update(meshTokens)
    .set({ lastUsedAt: new Date() })
    .where(eq(meshTokens.id, row.id));
  await next();
});

meshRoutes.get("/handshake", c =>
  c.json({
    ok: true,
    service: "alerta-mesh-raspberry",
    authenticated: true,
    gatewayId: c.get("meshTokenId"),
    ts: new Date().toISOString(),
  })
);

const telemetrySchema = z.object({
  type: z.literal("telemetry"),
  nodeKey: z.string().min(3).max(128),
  name: z.string().min(1).max(180),
  kind: z.enum(["base", "repeater", "point", "mobile"]).default("point"),
  location: z.string().max(255).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  battery: z.number().int().min(0).max(100).optional(),
  voltageMv: z.number().int().min(0).max(20000).optional(),
  rssi: z.number().int().min(-200).max(20).optional(),
  snr: z.number().min(-40).max(30).optional(),
  hops: z.number().int().min(0).max(100).optional(),
  firmware: z.string().max(80).optional(),
  protocol: z.enum(["meshtastic", "meshcore", "unknown"]).default("unknown"),
  isTest: z.boolean().default(false),
});

const incidentSchema = z.object({
  type: z.literal("incident"),
  externalId: z.string().min(3).max(128),
  kind: z.string().min(1).max(120),
  description: z.string().min(1).max(2000),
  priority: z.enum(["critical", "high", "medium", "low"]).default("high"),
  peopleCount: z.number().int().min(0).max(100000).optional(),
  reporterName: z.string().max(180).optional(),
  location: z.string().max(255).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  nodeKey: z.string().max(128).optional(),
  isTest: z.boolean().default(false),
});

const messageSchema = z.object({
  type: z.literal("message"),
  externalId: z.string().min(3).max(128),
  nodeKey: z.string().max(128).optional(),
  channel: z.string().min(1).max(120).default("general"),
  incidentExternalId: z.string().max(128).optional(),
  body: z.string().min(1).max(2000),
  priority: z.enum(["critical", "high", "normal"]).default("normal"),
  isTest: z.boolean().default(false),
});

const ackSchema = z.object({
  type: z.literal("ack"),
  externalId: z.string().min(3).max(128),
  status: z.enum(["acknowledged", "failed"]).default("acknowledged"),
});

meshRoutes.post(
  "/ingest",
  bodyLimit({
    maxSize: 1024 * 1024,
    onError: c => c.json({ error: "Carga excesiva." }, 413),
  }),
  async c => {
    const raw = await c.req.json().catch(() => null);
    const kind =
      raw && typeof raw === "object" && "type" in raw ? raw.type : "";
    const schema =
      kind === "telemetry"
        ? telemetrySchema
        : kind === "incident"
          ? incidentSchema
          : kind === "message"
            ? messageSchema
            : kind === "ack"
              ? ackSchema
              : null;
    if (!schema)
      return c.json(
        { error: "El tipo debe ser telemetry, incident, message o ack." },
        400
      );
    const parsed = schema.safeParse(raw);
    if (!parsed.success)
      return c.json(
        { error: "Datos inválidos.", details: parsed.error.flatten() },
        422
      );
    const input = parsed.data;
    const db = getDb();

    if (input.type === "telemetry") {
      const values = {
        ...input,
        latitude: input.latitude?.toFixed(7),
        longitude: input.longitude?.toFixed(7),
        snrTenths:
          input.snr === undefined ? undefined : Math.round(input.snr * 10),
        lastSeen: new Date(),
        updatedAt: new Date(),
      };
      const { snr: _snr, type: _type, ...persisted } = values;
      await db
        .insert(nodes)
        .values(persisted)
        .onDuplicateKeyUpdate({ set: persisted });
      const row = await db.query.nodes.findFirst({
        where: eq(nodes.nodeKey, input.nodeKey),
      });
      return c.json(
        { ok: true, nodeId: row?.id, receivedAt: new Date().toISOString() },
        202
      );
    }

    if (input.type === "incident") {
      let originNodeId: number | undefined;
      if (input.nodeKey)
        originNodeId = (
          await db.query.nodes.findFirst({
            where: eq(nodes.nodeKey, input.nodeKey),
          })
        )?.id;
      const { nodeKey: _nodeKey, type: _type, ...data } = input;
      const values = {
        ...data,
        publicId: `SOS-${randomBytes(4).toString("hex").toUpperCase()}`,
        originNodeId,
        latitude: input.latitude?.toFixed(7),
        longitude: input.longitude?.toFixed(7),
        status: "new" as const,
        updatedAt: new Date(),
      };
      await db
        .insert(incidents)
        .values(values)
        .onDuplicateKeyUpdate({
          set: {
            kind: values.kind,
            description: values.description,
            priority: values.priority,
            peopleCount: values.peopleCount,
            reporterName: values.reporterName,
            location: values.location,
            latitude: values.latitude,
            longitude: values.longitude,
            originNodeId: values.originNodeId,
            updatedAt: new Date(),
          },
        });
      const row = await db.query.incidents.findFirst({
        where: eq(incidents.externalId, input.externalId),
      });
      if (row)
        await db.insert(incidentEvents).values({
          incidentId: row.id,
          eventType: "gateway",
          message: `Evento ${input.externalId} recibido y persistido desde el gateway.`,
        });
      return c.json(
        { ok: true, incidentId: row?.id, publicId: row?.publicId },
        202
      );
    }

    if (input.type === "message") {
      let incidentId: number | undefined;
      if (input.incidentExternalId)
        incidentId = (
          await db.query.incidents.findFirst({
            where: eq(incidents.externalId, input.incidentExternalId),
          })
        )?.id;
      const {
        incidentExternalId: _incidentExternalId,
        type: _type,
        ...data
      } = input;
      await db
        .insert(messages)
        .values({
          ...data,
          incidentId,
          direction: "inbound",
          status: "received",
        })
        .onDuplicateKeyUpdate({
          set: { body: input.body, status: "received" },
        });
      const row = await db.query.messages.findFirst({
        where: eq(messages.externalId, input.externalId),
      });
      if (incidentId)
        await db
          .insert(incidentEvents)
          .values({ incidentId, eventType: "inbound", message: input.body });
      return c.json({ ok: true, messageId: row?.id }, 202);
    }

    const target = await db.query.messages.findFirst({
      where: eq(messages.externalId, input.externalId),
    });
    if (!target) return c.json({ error: "El mensaje no existe." }, 404);
    if (target.direction !== "outbound" || target.status !== "sent") {
      return c.json(
        {
          error:
            "Solo se puede confirmar un mensaje saliente retirado por el gateway.",
        },
        409
      );
    }
    await db
      .update(messages)
      .set({
        status: input.status,
        acknowledgedAt: input.status === "acknowledged" ? new Date() : null,
      })
      .where(eq(messages.id, target.id));
    return c.json({ ok: true }, 202);
  }
);

meshRoutes.get("/outbox", async c => {
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(c.req.query("limit") ?? "20", 10) || 20)
  );
  const rows = await getDb()
    .select()
    .from(messages)
    .where(eq(messages.status, "queued"))
    .orderBy(asc(messages.createdAt))
    .limit(limit);
  if (rows.length) {
    await getDb()
      .update(messages)
      .set({ status: "sent" })
      .where(
        and(
          inArray(
            messages.id,
            rows.map(row => row.id)
          ),
          eq(messages.status, "queued")
        )
      );
  }
  return c.json({
    messages: rows.map(row => ({
      id: row.id,
      externalId: row.externalId,
      nodeKey: row.nodeKey,
      channel: row.channel,
      body: row.body,
      priority: row.priority,
      createdAt: row.createdAt,
    })),
  });
});

meshRoutes.post(
  "/outbox/:id/ack",
  bodyLimit({ maxSize: 16 * 1024 }),
  async c => {
    const id = Number.parseInt(c.req.param("id"), 10);
    if (!Number.isInteger(id))
      return c.json({ error: "Identificador inválido." }, 400);
    const raw = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({ status: z.enum(["acknowledged", "failed"]) })
      .safeParse(raw);
    if (!parsed.success)
      return c.json({ error: "Debes indicar acknowledged o failed." }, 422);
    const db = getDb();
    const target = await db.query.messages.findFirst({
      where: eq(messages.id, id),
    });
    if (!target) return c.json({ error: "El mensaje no existe." }, 404);
    if (target.direction !== "outbound" || target.status !== "sent") {
      return c.json(
        {
          error:
            "Solo se puede confirmar un mensaje saliente retirado por el gateway.",
        },
        409
      );
    }
    await db
      .update(messages)
      .set({
        status: parsed.data.status,
        acknowledgedAt:
          parsed.data.status === "acknowledged" ? new Date() : null,
      })
      .where(eq(messages.id, id));
    return c.json({ ok: true }, 202);
  }
);
