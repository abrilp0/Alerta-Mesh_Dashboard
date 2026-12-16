import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminQuery, createRouter, publicQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { auditLogs, releases } from "@db/schema";
import { storage } from "./lib/storage";

export const releasesRouter = createRouter({
  publicList: publicQuery.query(async () =>
    getDb()
      .select({
        id: releases.id,
        artifactType: releases.artifactType,
        version: releases.version,
        versionCode: releases.versionCode,
        channel: releases.channel,
        fileName: releases.fileName,
        size: releases.size,
        sha256: releases.sha256,
        minAndroid: releases.minAndroid,
        architecture: releases.architecture,
        targetPlatform: releases.targetPlatform,
        protocolSupport: releases.protocolSupport,
        notes: releases.notes,
        downloads: releases.downloads,
        published: releases.published,
        publishedAt: releases.publishedAt,
        createdAt: releases.createdAt,
      })
      .from(releases)
      .where(eq(releases.published, true))
      .orderBy(desc(releases.versionCode))
  ),

  listAll: adminQuery.query(async () =>
    getDb().select().from(releases).orderBy(desc(releases.versionCode))
  ),

  setPublished: adminQuery
    .input(
      z.object({ id: z.number().int().positive(), published: z.boolean() })
    )
    .mutation(async ({ ctx, input }) => {
      const row = await getDb().query.releases.findFirst({
        where: eq(releases.id, input.id),
      });
      if (!row)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "La versión no existe.",
        });
      if (
        input.published &&
        !(await storage.fileExists({ fileKey: row.storageKey }))
      ) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "El archivo ya no está disponible en almacenamiento.",
        });
      }
      await getDb()
        .update(releases)
        .set({
          published: input.published,
          publishedAt: input.published ? new Date() : row.publishedAt,
        })
        .where(eq(releases.id, input.id));
      await getDb()
        .insert(auditLogs)
        .values({
          actorUserId: ctx.user.id,
          action: input.published ? "publish" : "unpublish",
          entity: "release",
          entityId: row.id.toString(),
          detail: row.version,
        });
      return { ok: true };
    }),

  download: publicQuery
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const row = await getDb().query.releases.findFirst({
        where: eq(releases.id, input.id),
      });
      if (!row || !row.published)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "La versión no está publicada.",
        });
      return {
        url: `/api/releases-download/${row.id}`,
        fileName: row.fileName,
        sha256: row.sha256,
      };
    }),

  adminDownload: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input }) => {
      const row = await getDb().query.releases.findFirst({
        where: eq(releases.id, input.id),
      });
      if (!row)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "La versión no existe.",
        });
      return {
        url: `/api/releases-download/${row.id}/admin`,
        fileName: row.fileName,
        sha256: row.sha256,
      };
    }),

  remove: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const row = await getDb().query.releases.findFirst({
        where: eq(releases.id, input.id),
      });
      if (!row)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "La versión no existe.",
        });
      await storage.deleteFile({ fileKey: row.storageKey });
      await getDb().delete(releases).where(eq(releases.id, row.id));
      await getDb()
        .insert(auditLogs)
        .values({
          actorUserId: ctx.user.id,
          action: "delete",
          entity: "release",
          entityId: row.id.toString(),
          detail: row.version,
        });
      return { ok: true };
    }),
});
