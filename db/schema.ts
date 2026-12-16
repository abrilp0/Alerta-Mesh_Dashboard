import {
  bigint,
  boolean,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import type { ExperimentalFeatureCollection } from "@contracts/map";

export const users = mysqlTable("users", {
  id: bigint("id", { mode: "number", unsigned: true })
    .autoincrement()
    .notNull()
    .unique(),
  unionId: varchar("unionId", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 320 }),
  avatar: text("avatar"),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
  lastSignInAt: timestamp("lastSignInAt").defaultNow().notNull(),
});

export const nodes = mysqlTable(
  "nodes",
  {
    id: bigint("id", { mode: "number", unsigned: true })
      .autoincrement()
      .notNull()
      .unique(),
    nodeKey: varchar("nodeKey", { length: 128 }).notNull().unique(),
    name: varchar("name", { length: 180 }).notNull(),
    kind: mysqlEnum("kind", ["base", "repeater", "point", "mobile"])
      .default("point")
      .notNull(),
    location: varchar("location", { length: 255 }),
    latitude: decimal("latitude", { precision: 10, scale: 7 }),
    longitude: decimal("longitude", { precision: 10, scale: 7 }),
    battery: int("battery"),
    voltageMv: int("voltageMv"),
    rssi: int("rssi"),
    snrTenths: int("snrTenths"),
    hops: int("hops"),
    firmware: varchar("firmware", { length: 80 }),
    protocol: mysqlEnum("protocol", ["meshtastic", "meshcore", "unknown"])
      .default("unknown")
      .notNull(),
    lastSeen: timestamp("lastSeen"),
    isTest: boolean("isTest").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  table => ({ lastSeenIdx: index("nodes_last_seen_idx").on(table.lastSeen) })
);

export const incidents = mysqlTable(
  "incidents",
  {
    id: bigint("id", { mode: "number", unsigned: true })
      .autoincrement()
      .notNull()
      .unique(),
    publicId: varchar("publicId", { length: 40 }).notNull().unique(),
    externalId: varchar("externalId", { length: 128 }).unique(),
    kind: varchar("kind", { length: 120 }).notNull(),
    description: text("description").notNull(),
    priority: mysqlEnum("priority", ["critical", "high", "medium", "low"])
      .default("medium")
      .notNull(),
    status: mysqlEnum("status", ["new", "assigned", "enroute", "resolved"])
      .default("new")
      .notNull(),
    peopleCount: int("peopleCount"),
    reporterName: varchar("reporterName", { length: 180 }),
    location: varchar("location", { length: 255 }),
    latitude: decimal("latitude", { precision: 10, scale: 7 }),
    longitude: decimal("longitude", { precision: 10, scale: 7 }),
    originNodeId: bigint("originNodeId", { mode: "number", unsigned: true }),
    assignedUnit: varchar("assignedUnit", { length: 180 }),
    isTest: boolean("isTest").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    resolvedAt: timestamp("resolvedAt"),
  },
  table => ({ statusIdx: index("incidents_status_idx").on(table.status) })
);

export const incidentEvents = mysqlTable(
  "incident_events",
  {
    id: bigint("id", { mode: "number", unsigned: true })
      .autoincrement()
      .notNull()
      .unique(),
    incidentId: bigint("incidentId", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    actorUserId: bigint("actorUserId", { mode: "number", unsigned: true }),
    eventType: varchar("eventType", { length: 80 }).notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    incidentIdx: index("incident_events_incident_idx").on(table.incidentId),
  })
);

export const messages = mysqlTable(
  "messages",
  {
    id: bigint("id", { mode: "number", unsigned: true })
      .autoincrement()
      .notNull()
      .unique(),
    externalId: varchar("externalId", { length: 128 }).unique(),
    direction: mysqlEnum("direction", ["inbound", "outbound"]).notNull(),
    channel: varchar("channel", { length: 120 }).default("general").notNull(),
    nodeKey: varchar("nodeKey", { length: 128 }),
    incidentId: bigint("incidentId", { mode: "number", unsigned: true }),
    body: text("body").notNull(),
    priority: mysqlEnum("priority", ["critical", "high", "normal"])
      .default("normal")
      .notNull(),
    status: mysqlEnum("status", [
      "received",
      "queued",
      "sent",
      "acknowledged",
      "failed",
    ]).notNull(),
    isTest: boolean("isTest").default(false).notNull(),
    createdBy: bigint("createdBy", { mode: "number", unsigned: true }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    acknowledgedAt: timestamp("acknowledgedAt"),
  },
  table => ({ statusIdx: index("messages_status_idx").on(table.status) })
);

export const releases = mysqlTable("releases", {
  id: bigint("id", { mode: "number", unsigned: true })
    .autoincrement()
    .notNull()
    .unique(),
  artifactType: mysqlEnum("artifactType", ["apk", "firmware"])
    .default("apk")
    .notNull(),
  version: varchar("version", { length: 60 }).notNull().unique(),
  versionCode: int("versionCode").notNull().unique(),
  channel: mysqlEnum("channel", ["stable", "beta"]).default("stable").notNull(),
  fileName: varchar("fileName", { length: 255 }).notNull(),
  storageKey: varchar("storageKey", { length: 512 }).notNull().unique(),
  size: bigint("size", { mode: "number" }).notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  minAndroid: varchar("minAndroid", { length: 60 }),
  architecture: varchar("architecture", { length: 100 })
    .default("arm64-v8a")
    .notNull(),
  targetPlatform: varchar("targetPlatform", { length: 120 }),
  protocolSupport: varchar("protocolSupport", { length: 180 }),
  notes: text("notes"),
  published: boolean("published").default(false).notNull(),
  downloads: int("downloads").default(0).notNull(),
  uploadedBy: bigint("uploadedBy", {
    mode: "number",
    unsigned: true,
  }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  publishedAt: timestamp("publishedAt"),
});

export const mapDatasets = mysqlTable("map_datasets", {
  id: bigint("id", { mode: "number", unsigned: true })
    .autoincrement()
    .primaryKey(),
  name: varchar("name", { length: 180 }).notNull(),
  sourceFileName: varchar("sourceFileName", { length: 255 }).notNull(),
  storageKey: varchar("storageKey", { length: 512 }).notNull().unique(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  rowCount: int("rowCount").notNull(),
  payload: json("payload").$type<ExperimentalFeatureCollection>().notNull(),
  active: boolean("active").default(true).notNull(),
  uploadedBy: bigint("uploadedBy", {
    mode: "number",
    unsigned: true,
  }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const meshTokens = mysqlTable("mesh_tokens", {
  id: bigint("id", { mode: "number", unsigned: true })
    .autoincrement()
    .notNull()
    .unique(),
  name: varchar("name", { length: 180 }).notNull(),
  prefix: varchar("prefix", { length: 24 }).notNull(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
  active: boolean("active").default(true).notNull(),
  createdBy: bigint("createdBy", { mode: "number", unsigned: true }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  lastUsedAt: timestamp("lastUsedAt"),
});

export const auditLogs = mysqlTable("audit_logs", {
  id: bigint("id", { mode: "number", unsigned: true })
    .autoincrement()
    .notNull()
    .unique(),
  actorUserId: bigint("actorUserId", { mode: "number", unsigned: true }),
  action: varchar("action", { length: 120 }).notNull(),
  entity: varchar("entity", { length: 80 }).notNull(),
  entityId: varchar("entityId", { length: 80 }),
  detail: text("detail"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const localAuthAccounts = mysqlTable("local_auth_accounts", {
  id: bigint("id", { mode: "number", unsigned: true })
    .autoincrement()
    .primaryKey(),
  userId: bigint("userId", { mode: "number", unsigned: true })
    .notNull()
    .unique(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

export const localAuthBootstrap = mysqlTable("local_auth_bootstrap", {
  id: int("id").autoincrement().primaryKey(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  consumedAt: timestamp("consumedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Node = typeof nodes.$inferSelect;
export type Incident = typeof incidents.$inferSelect;
export type IncidentEvent = typeof incidentEvents.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Release = typeof releases.$inferSelect;
export type MeshToken = typeof meshTokens.$inferSelect;
