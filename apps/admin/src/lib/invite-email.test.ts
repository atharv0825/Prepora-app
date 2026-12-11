import { describe, expect, it } from "vitest";
import { INVITE_FROM, inviteEmail, inviteLink, isEmail, parseEmailList } from "./invite-email";

describe("beta invite email", () => {
  it("reads a pasted list of addresses", () => {
    expect(parseEmailList(" A@x.com, b@y.in;\nA@X.com  c@z.org ")).toEqual(["a@x.com", "b@y.in", "c@z.org"]);
    expect(parseEmailList("  ")).toEqual([]);
  });

  it("checks addresses loosely", () => {
    expect(isEmail("a@x.com")).toBe(true);
    expect(isEmail("a@x")).toBe(false);
    expect(isEmail("not an email")).toBe(false);
  });

  it("links to the site's sign-in page", () => {
    expect(inviteLink("https://prepora.site/")).toBe("https://prepora.site/login?invite=1");
  });

  it("comes from hello@prepora.site with text and HTML, and escapes the address", () => {
    const m = inviteEmail('a"<b>@x.com', "https://staging.prepora.site");
    expect(m.from).toEqual(INVITE_FROM);
    expect(m.text).toContain("https://staging.prepora.site/login?invite=1");
    expect(m.html).toContain("a&quot;&lt;b&gt;@x.com");
    expect(m.html).not.toContain("<b>@");
    expect(m.text).not.toMatch(/credit/i);
  });
});
