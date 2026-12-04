import { describe, expect, it } from "vitest";
import { AppConfig, AppConfigUpdate, conversionRate } from "./app-config";

describe("app config contract (M11-A1)", () => {
  it("parses the public config", () => {
    expect(AppConfig.parse({ maintenance_mode: false, maintenance_message: "", banner: null, beta_mode: false }).banner).toBeNull();
  });
  it("an active banner needs text", () => {
    const base = { maintenance_mode: false, maintenance_message: "", banner_tone: "info", beta_mode: false } as const;
    expect(AppConfigUpdate.safeParse({ ...base, banner_active: true, banner_text: "  " }).success).toBe(false);
    expect(AppConfigUpdate.safeParse({ ...base, banner_active: false, banner_text: "" }).success).toBe(true);
  });
  it("conversion rate", () => {
    expect(conversionRate(3, 40)).toBe(7.5);
    expect(conversionRate(0, 0)).toBe(0);
  });
});
