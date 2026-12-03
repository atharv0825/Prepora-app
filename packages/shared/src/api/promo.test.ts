import { describe, expect, it } from "vitest";
import { parsePromoCode, PROMO_MESSAGES, PromoCodeInput, promoPayload, promoSummary, PromoProblem, RedeemPromoResult } from "./promo";

describe("promo contract (M11.5)", () => {
  it("parses codes", () => {
    expect(parsePromoCode(" welcome-25 ")).toBe("WELCOME-25");
    expect(parsePromoCode("ab")).toBeNull();
    expect(parsePromoCode("-ABC")).toBeNull();
  });

  it("has a message for every refusal", () => {
    for (const p of PromoProblem.options) expect(PROMO_MESSAGES[p]).toBeTruthy();
  });

  it("validates redeem results", () => {
    expect(RedeemPromoResult.parse({ status: "redeemed", credits: 25, expires_at: "2027-01-01T00:00:00Z" })).toMatchObject({ credits: 25 });
    expect(RedeemPromoResult.parse({ status: "used_up" })).toEqual({ status: "used_up" });
  });

  it("requires the fields of each kind and sends only those", () => {
    expect(PromoCodeInput.safeParse({ code: "x1y", kind: "credits", credits: 5 }).success).toBe(false); // no days
    const v = PromoCodeInput.parse({ code: "tenoff", kind: "percent", percent_off: 10, credits: 99, product_kinds: ["topup"] });
    expect(v.code).toBe("TENOFF");
    expect(promoPayload(v)).toMatchObject({ percent_off: 10, credits: null, product_kinds: ["topup"] });
    expect(PromoCodeInput.safeParse({ code: "fix", kind: "fixed", amount_off_minor: 5000 }).success).toBe(false); // no currency
    expect(PromoCodeInput.safeParse({ code: "dates", kind: "percent", percent_off: 5, starts_at: "2027-02-01", ends_at: "2027-01-01" }).success).toBe(false);
  });

  it("summarises a code", () => {
    expect(promoSummary({ kind: "credits", credits: 25, credit_days: 30 })).toBe("25 credits for 30 days");
    expect(promoSummary({ kind: "percent", percent_off: 10 })).toBe("10% off");
    expect(promoSummary({ kind: "fixed", amount_off_minor: 10000, currency: "INR" })).toBe("₹100 off");
  });
});
