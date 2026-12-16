import { desc, eq } from "drizzle-orm";
import { createRouter, publicQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { mapDatasets } from "@db/schema";
import type { ExperimentalMapResponse } from "@contracts/map";

export const mapRouter = createRouter({
  active: publicQuery.query(async (): Promise<ExperimentalMapResponse | null> => {
    const [row] = await getDb()
      .select()
      .from(mapDatasets)
      .where(eq(mapDatasets.active, true))
      .orderBy(desc(mapDatasets.id))
      .limit(1);
    if (!row) return null;
    return {
      data: row.payload,
      metadata: {
        sourceType: "excel",
        sourceFileName: row.sourceFileName,
        importedAt: row.createdAt,
        rowCount: row.rowCount,
        sha256: row.sha256,
      },
    };
  }),
});
