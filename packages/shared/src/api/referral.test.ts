import { describe, expect, it } from "vitest";
import { MyReferral, parseReferralCode, referralLink, referralMessage } from "./referral";

describe("referral contract (M11.5)", () => {
  it("parses codes: upper case, 8 readable characters only", () => {
    expect(parseReferralCode(" abcd2345 ")).toBe("ABCD2345");
    expect(parseReferralCode("ABCD0345")).toBeNull(); // 0 isn't used
    expect(parseReferralCode("ABCDI345")).toBeNull(); // nor I
    expect(parseReferralCode("ABC")).toBeNull();
    expect(parseReferralCode(null)).toBeNull();
  });

  it("builds the share link and message", () => {
    const link = referralLink("https://prepora.site/", "ABCD2345");
    expect(link).toBe("https://prepora.site/r/ABCD2345");
    expect(referralMessage(link, 10)).toContain("10 free credits");
    expect(referralMessage(link, 10)).toContain(link);
  });

  it("validates get_my_referral()", () => {
    const ok = MyReferral.safeParse({ code: "ABCD2345", enabled: true, referrer_credits: 20, invitee_credits: 10, credit_days: 90, joined: 2, rewarded: 1, credits_earned: 20 });
    expect(ok.success).toBe(true);
  });
});
