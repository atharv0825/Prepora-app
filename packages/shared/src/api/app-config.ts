// App config and the admin dashboard (M11-A1).
//
//   rpc get_app_config()          → AppConfig      public: maintenance mode, the banner, beta mode
//   rpc get_my_app_access()       → AppAccess      the signed-in student: kept out by maintenance / beta?
//   rpc admin_dashboard_metrics() → DashboardMetrics (admins)
//   rpc admin_audit_log(...)      → AuditLogPage     (admins)
import { z } from "zod";

export const AppConfig = z.object({
  maintenance_mode: z.boolean(),
  maintenance_message: z.string(),
  banner: z.object({ text: z.string(), tone: z.enum(["info", "warning"]) }).nullable(),
  beta_mode: z.boolean(),
});
export type AppConfig = z.infer<typeof AppConfig>;

export const AppAccess = z.object({ maintenance: z.boolean(), beta_waiting: z.boolean(), message: z.string() });
export type AppAccess = z.infer<typeof AppAccess>;

const money = z.record(z.string(), z.number());

export const DashboardMetrics = z.object({
  users: z.object({ total: z.number(), today: z.number(), last_7_days: z.number(), last_30_days: z.number() }),
  signups_by_country: z.array(z.object({ country: z.string().nullable(), count: z.number() })),
  active: z.object({ today: z.number(), last_7_days: z.number(), last_30_days: z.number() }),
  plans: z.record(z.string(), z.number()),
  conversions: z.object({ last_30_days: z.number(), paying_now: z.number() }),
  mrr: money,
  revenue_this_month: money,
  ai_this_month: z.object({ cost_usd: z.number(), credits: z.number(), calls: z.number() }),
  waitlist: z.object({ total: z.number(), waiting: z.number() }),
});
export type DashboardMetrics = z.infer<typeof DashboardMetrics>;

export const AuditEntry = z.object({
  id: z.number(),
  action: z.string(),
  entity: z.string(),
  entity_id: z.string().nullable(),
  details: z.record(z.string(), z.unknown()),
  at: z.string(),
  admin_id: z.string().nullable(),
  admin_name: z.string().nullable(),
  admin_email: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof AuditEntry>;

export const AuditLogPage = z.object({
  entries: z.array(AuditEntry),
  entities: z.array(z.string()),
  admins: z.array(z.object({ id: z.string(), name: z.string().nullable() })),
});
export type AuditLogPage = z.infer<typeof AuditLogPage>;

export const AppConfigUpdate = z.object({
  maintenance_mode: z.boolean(),
  maintenance_message: z.string().trim().max(300),
  banner_active: z.boolean(),
  banner_text: z.string().trim().max(200),
  banner_tone: z.enum(["info", "warning"]),
  beta_mode: z.boolean(),
}).refine((v) => !v.banner_active || v.banner_text.length > 0, { path: ["banner_text"], message: "Write the banner text, or turn the banner off." });
export type AppConfigUpdate = z.infer<typeof AppConfigUpdate>;

/** Paid conversion rate in %, one decimal (0 when there are no users). */
export const conversionRate = (paying: number, total: number) => (total > 0 ? Math.round((paying / total) * 1000) / 10 : 0);
