import { randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminQuery, authedQuery, createRouter } from "./middleware";
import { getDb } from "./queries/connection";
import {
  auditLogs,
  incidentEvents,
  incidents,
  meshTokens,
  messages,
  nodes,
} from "@db/schema";

async function audit(
  actorUserId: number | undefined,
  action: string,
  entity: string,
  entityId?: number | string,
  detail?: string
) {
  await getDb().insert(auditLogs).values({
    actorUserId,
    action,
    entity,
    entityId: entityId?.toString(),
    detail,
  });
}

const prioritySchema = z.enum(["critical", "high", "medium", "low"]);
const statusSchema = z.enum(["new", "assigned", "enroute", "resolved"]);

export const operationsRouter = createRouter({
  state: authedQuery.query(async () => {
    const db = getDb();
    const [nodeRows, incidentRows, eventRows, messageRows, activityRows] =
      await Promise.all([
        db.select().from(nodes).orderBy(desc(nodes.lastSeen)),
        db
          .select()
          .from(incidents)
          .orderBy(desc(incidents.createdAt))
          .limit(300),
        db
          .select()
          .from(incidentEvents)
          .orderBy(desc(incidentEvents.createdAt))
          .limit(500),
        db.select().from(messages).orderBy(desc(messages.createdAt)).limit(300),
        db
          .select()
          .from(auditLogs)
          .orderBy(desc(auditLogs.createdAt))
          .limit(80),
      ]);
    return {
      nodes: nodeRows,
      incidents: incidentRows,
      events: eventRows,
      messages: messageRows,
      activity: activityRows,
    };
  }),

  createIncident: authedQuery
    .input(
      z.object({
        kind: z.string().trim().min(3).max(120),
        description: z.string().trim().min(5).max(2000),
        priority: prioritySchema,
        peopleCount: z.number().int().min(0).max(100000).optional(),
        reporterName: z.string().trim().max(180).optional(),
        location: z.string().trim().max(255).optional(),
        latitude: z.number().min(-90).max(90).optional(),
        longitude: z.number().min(-180).max(180).optional(),
        originNodeId: z.number().int().positive().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const publicId = `SOS-${new Date().getFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
      await getDb()
        .insert(incidents)
        .values({
          ...input,
          publicId,
          latitude: input.latitude?.toFixed(7),
          longitude: input.longitude?.toFixed(7),
          isTest: false,
        });
      const created = await getDb().query.incidents.findFirst({
        where: eq(incidents.publicId, publicId),
      });
      if (!created)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "No fue posible confirmar el registro.",
        });
      const id = created.id;
      await getDb().insert(incidentEvents).values({
        incidentId: id,
        actorUserId: ctx.user.id,
        eventType: "created",
        message: "Incidente registrado manualmente por un operador.",
      });
      await audit(ctx.user.id, "create", "incident", id, publicId);
      return { id, publicId };
    }),

  updateIncident: authedQuery
    .input(
      z.object({
        id: z.number().int().positive(),
        status: statusSchema.optional(),
        priority: prioritySchema.optional(),
        assignedUnit: z.string().trim().max(180).nullable().optional(),
        note: z.string().trim().min(2).max(1000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const current = await getDb().query.incidents.findFirst({
        where: eq(incidents.id, input.id),
      });
      if (!current)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "El incidente no existe.",
        });
      const status = input.status ?? current.status;
      await getDb()
        .update(incidents)
        .set({
          status,
          priority: input.priority ?? current.priority,
          assignedUnit:
            input.assignedUnit === undefined
              ? current.assignedUnit
              : input.assignedUnit,
          updatedAt: new Date(),
          resolvedAt:
            status === "resolved" ? (current.resolvedAt ?? new Date()) : null,
        })
        .where(eq(incidents.id, input.id));
      await getDb().insert(incidentEvents).values({
        incidentId: input.id,
        actorUserId: ctx.user.id,
        eventType: "update",
        message: input.note,
      });
      await audit(
        ctx.user.id,
        "update",
        "incident",
        input.id,
        `${current.status} → ${status}`
      );
      return { ok: true };
    }),

  addIncidentNote: authedQuery
    .input(
      z.object({
        incidentId: z.number().int().positive(),
        message: z.string().trim().min(2).max(1000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await getDb().insert(incidentEvents).values({
        incidentId: input.incidentId,
        actorUserId: ctx.user.id,
        eventType: "note",
        message: input.message,
      });
      await audit(ctx.user.id, "note", "incident", input.incidentId);
      return { ok: true };
    }),

  upsertNode: adminQuery
    .input(
      z.object({
        nodeKey: z.string().trim().min(3).max(128),
        name: z.string().trim().min(3).max(180),
        kind: z.enum(["base", "repeater", "point", "mobile"]),
        location: z.string().trim().max(255).optional(),
        latitude: z.number().min(-90).max(90).optional(),
        longitude: z.number().min(-180).max(180).optional(),
        firmware: z.string().trim().max(80).optional(),
        protocol: z.enum(["meshtastic", "meshcore", "unknown"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const values = {
        ...input,
        latitude: input.latitude?.toFixed(7),
        longitude: input.longitude?.toFixed(7),
        isTest: false,
      };
      await getDb()
        .insert(nodes)
        .values(values)
        .onDuplicateKeyUpdate({ set: { ...values, updatedAt: new Date() } });
      const row = await getDb().query.nodes.findFirst({
        where: eq(nodes.nodeKey, input.nodeKey),
      });
      await audit(ctx.user.id, "upsert", "node", row?.id, input.nodeKey);
      return { id: row?.id };
    }),

  sendMessage: authedQuery
    .input(
      z.object({
        body: z.string().trim().min(1).max(500),
        channel: z.string().trim().min(1).max(120),
        nodeKey: z.string().trim().max(128).optional(),
        incidentId: z.number().int().positive().optional(),
        priority: z.enum(["critical", "high", "normal"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const externalId = `c2-${Date.now()}-${randomBytes(4).toString("hex")}`;
      await getDb()
        .insert(messages)
        .values({
          ...input,
          externalId,
          direction: "outbound",
          status: "queued",
          isTest: false,
          createdBy: ctx.user.id,
        });
      const created = await getDb().query.messages.findFirst({
        where: eq(messages.externalId, externalId),
      });
      if (!created)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "No fue posible confirmar el mensaje.",
        });
      const id = created.id;
      if (input.incidentId) {
        await getDb()
          .insert(incidentEvents)
          .values({
            incidentId: input.incidentId,
            actorUserId: ctx.user.id,
            eventType: "outbound",
            message: `Mensaje agregado a la bandeja del gateway: ${input.body}`,
          });
      }
      await audit(ctx.user.id, "queue", "message", id, externalId);
      return { id, externalId, status: "queued" as const };
    }),

  clearTestData: adminQuery.mutation(async ({ ctx }) => {
    const db = getDb();
    await db.delete(incidentEvents).where(eq(incidentEvents.actorUserId, -1));
    const testIncidents = await db
      .select({ id: incidents.id })
      .from(incidents)
      .where(eq(incidents.isTest, true));
    for (const row of testIncidents)
      await db
        .delete(incidentEvents)
        .where(eq(incidentEvents.incidentId, row.id));
    await db.delete(messages).where(eq(messages.isTest, true));
    await db.delete(incidents).where(eq(incidents.isTest, true));
    await db.delete(nodes).where(eq(nodes.isTest, true));
    await audit(
      ctx.user.id,
      "clear_test_data",
      "system",
      undefined,
      `${testIncidents.length} incidentes de ensayo eliminados`
    );
    return { ok: true, removed: testIncidents.length };
  }),

  tokens: createRouter({
    list: adminQuery.query(async () =>
      getDb()
        .select({
          id: meshTokens.id,
          name: meshTokens.name,
          prefix: meshTokens.prefix,
          active: meshTokens.active,
          createdAt: meshTokens.createdAt,
          lastUsedAt: meshTokens.lastUsedAt,
        })
        .from(meshTokens)
        .orderBy(desc(meshTokens.createdAt))
    ),
    create: adminQuery
      .input(z.object({ name: z.string().trim().min(3).max(180) }))
      .mutation(async ({ ctx, input }) => {
        const token = `amsh_${randomBytes(32).toString("base64url")}`;
        const tokenHash = (await import("node:crypto"))
          .createHash("sha256")
          .update(token)
          .digest("hex");
        const prefix = token.slice(0, 13);
        await getDb().insert(meshTokens).values({
          name: input.name,
          prefix,
          tokenHash,
          createdBy: ctx.user.id,
        });
        const created = await getDb().query.meshTokens.findFirst({
          where: eq(meshTokens.tokenHash, tokenHash),
        });
        if (!created)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "No fue posible confirmar la credencial.",
          });
        const id = created.id;
        await audit(ctx.user.id, "create", "mesh_token", id, input.name);
        return { id, token, prefix };
      }),
    revoke: adminQuery
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        await getDb()
          .update(meshTokens)
          .set({ active: false })
          .where(and(eq(meshTokens.id, input.id), eq(meshTokens.active, true)));
        await audit(ctx.user.id, "revoke", "mesh_token", input.id);
        return { ok: true };
      }),
  }),
});
