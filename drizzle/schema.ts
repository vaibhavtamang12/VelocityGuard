import { index, int, json, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const transactions = mysqlTable("transactions", {
  id: int("id").autoincrement().primaryKey(),
  transactionId: varchar("transactionId", { length: 80 }).notNull().unique(),
  timestampMs: varchar("timestampMs", { length: 20 }).notNull(),
  userId: varchar("userId", { length: 80 }).notNull(),
  merchantId: varchar("merchantId", { length: 80 }).notNull(),
  amountPaise: int("amountPaise").notNull(),
  currency: varchar("currency", { length: 8 }).notNull(),
  ipHash: varchar("ipHash", { length: 128 }).notNull(),
  country: varchar("country", { length: 4 }).notNull(),
  deviceId: varchar("deviceId", { length: 80 }).notNull(),
  cardToken: varchar("cardToken", { length: 80 }).notNull(),
  paymentMethod: varchar("paymentMethod", { length: 16 }).notNull(),
  scenario: varchar("scenario", { length: 32 }).notNull(),
  riskScore: int("riskScore").notNull(),
  decision: mysqlEnum("decision", ["ALLOW", "MONITOR", "STEP_UP", "BLOCK"]).notNull(),
  featureJson: json("featureJson").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("transaction_merchant_time_idx").on(table.merchantId, table.timestampMs),
  index("transaction_user_time_idx").on(table.userId, table.timestampMs),
]);

export const incidents = mysqlTable("incidents", {
  id: varchar("id", { length: 80 }).primaryKey(),
  merchantId: varchar("merchantId", { length: 80 }).notNull(),
  severity: mysqlEnum("severity", ["LOW", "HIGH", "CRITICAL"]).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  riskScore: int("riskScore").notNull(),
  status: mysqlEnum("status", ["OPEN", "MONITORING", "RECOVERED"]).default("OPEN").notNull(),
  explanationJson: json("explanationJson").notNull(),
  evidenceJson: json("evidenceJson").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("incident_merchant_status_idx").on(table.merchantId, table.status)]);

export const circuitBreakers = mysqlTable("circuitBreakers", {
  id: int("id").autoincrement().primaryKey(),
  merchantId: varchar("merchantId", { length: 80 }).notNull().unique(),
  state: varchar("state", { length: 32 }).notNull(),
  active: int("active").notNull(),
  cooldownEndsAtMs: varchar("cooldownEndsAtMs", { length: 20 }),
  reason: text("reason"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const auditLogs = mysqlTable("auditLogs", {
  id: int("id").autoincrement().primaryKey(),
  eventType: varchar("eventType", { length: 64 }).notNull(),
  entityType: varchar("entityType", { length: 32 }).notNull(),
  entityId: varchar("entityId", { length: 80 }).notNull(),
  payloadJson: json("payloadJson").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("audit_entity_time_idx").on(table.entityType, table.entityId, table.createdAt)]);

export const graphRelationships = mysqlTable("graphRelationships", {
  id: int("id").autoincrement().primaryKey(),
  sourceNode: varchar("sourceNode", { length: 128 }).notNull(),
  targetNode: varchar("targetNode", { length: 128 }).notNull(),
  relation: varchar("relation", { length: 32 }).notNull(),
  weight: int("weight").notNull().default(1),
  lastObservedAtMs: varchar("lastObservedAtMs", { length: 20 }).notNull(),
}, table => [index("graph_pair_idx").on(table.sourceNode, table.targetNode)]);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
