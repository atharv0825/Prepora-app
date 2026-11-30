import { describe, expect, it } from "vitest";
import { DailyTestResult, DailyTests, dailyTestsLeft, dailyTestsMessage, dailyTestsText, practiceModules } from "./daily-tests";

const today = {
  applies: true,
  timezone: "Asia/Kolkata",
  day: "2026-12-01",
  resets_at: "2026-12-01T18:30:00Z",
  modules: practiceModules.map((module) => ({ module, used: module === "reading" ? 2 : 0, limit: 2 })),
};

describe("DailyTests (M10-C1)", () => {
  it("accepts one entry per section, in order", () => {
    expect(DailyTests.parse(today)).toEqual(today);
  });

  it("refuses a missing or reordered section", () => {
    expect(DailyTests.safeParse({ ...today, modules: today.modules.slice(1) }).success).toBe(false);
    expect(DailyTests.safeParse({ ...today, modules: [...today.modules].reverse() }).success).toBe(false);
  });

  it("parses both use_daily_test results", () => {
    const base = { module: "writing", used: 4, limit: 4, resets_at: "2026-12-01T18:30:00Z" };
    expect(DailyTestResult.parse({ ok: true, counted: true, ...base }).ok).toBe(true);
    expect(DailyTestResult.parse({ ok: false, code: "daily_tests_reached", ...base }).ok).toBe(false);
    expect(DailyTestResult.safeParse({ ok: false, code: "allowance_exceeded", ...base }).success).toBe(false);
  });
});

describe("daily test helpers", () => {
  it("counts what's left, never below 0", () => {
    expect(dailyTestsLeft({ used: 1, limit: 4 })).toBe(3);
    expect(dailyTestsLeft({ used: 5, limit: 4 })).toBe(0);
    expect(dailyTestsText({ used: 2, limit: 4 })).toBe("2 of 4 new tests left today");
  });

  it("tells Gold about Platinum, and Platinum nothing more", () => {
    expect(dailyTestsMessage(2, "gold").body).toContain("Platinum gets 4 a day");
    expect(dailyTestsMessage(4, "platinum").body).not.toContain("Platinum");
  });
});
