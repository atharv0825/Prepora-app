import type { PostHog } from "posthog-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const posthog = vi.hoisted(() => ({
  distinctId: "anon-123",
  get_distinct_id: vi.fn(function (this: { distinctId: string }) {
    return this.distinctId;
  }),
  identify: vi.fn(),
  setPersonProperties: vi.fn(),
  reset: vi.fn(),
  capture: vi.fn(),
}));
const sentry = vi.hoisted(() => ({ setUser: vi.fn() }));

vi.mock("@sentry/nextjs", () => sentry);

const { identifyUser, resetUser, track } = await import("./index");
const { markPosthogPending, resetPosthogForTests, setPosthog } = await import("./posthog");
const loaded = () => setPosthog(posthog as unknown as PostHog);

beforeEach(() => {
  vi.clearAllMocks();
  resetPosthogForTests();
  posthog.distinctId = "anon-123";
  vi.stubGlobal("window", {});
});

describe("identifyUser", () => {
  it("identifies a new user in PostHog and sets the Sentry user to the id only", () => {
    loaded();
    identifyUser("user-1", { plan: "free", country_code: "IN" });
    expect(posthog.identify).toHaveBeenCalledWith("user-1", { plan: "free", country_code: "IN" });
    expect(sentry.setUser).toHaveBeenCalledWith({ id: "user-1" });
  });

  it("doesn't identify again when PostHog already knows the user; updates properties instead", () => {
    loaded();
    posthog.distinctId = "user-1";
    identifyUser("user-1", { plan: "gold" });
    expect(posthog.identify).not.toHaveBeenCalled();
    expect(posthog.setPersonProperties).toHaveBeenCalledWith({ plan: "gold" });
  });

  it("still sets the Sentry user when PostHog is off (no key / local dev)", () => {
    identifyUser("user-1", { plan: "free" });
    expect(posthog.identify).not.toHaveBeenCalled();
    expect(sentry.setUser).toHaveBeenCalledWith({ id: "user-1" });
  });
});

describe("resetUser", () => {
  it("forgets the user in both tools", () => {
    loaded();
    resetUser();
    expect(posthog.reset).toHaveBeenCalled();
    expect(sentry.setUser).toHaveBeenCalledWith(null);
  });
});

describe("track", () => {
  it("captures typed events once PostHog is loaded", () => {
    loaded();
    track("login_completed", { method: "google" });
    expect(posthog.capture).toHaveBeenCalledWith("login_completed", { method: "google" });
  });

  it("drops events when PostHog is off", () => {
    track("login_completed", { method: "google" });
    loaded();
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it("keeps events made while PostHog is still loading, then sends them in order (M11-F4)", () => {
    markPosthogPending();
    track("login_completed", { method: "google" });
    identifyUser("user-1", { plan: "free" });
    expect(posthog.capture).not.toHaveBeenCalled();
    loaded();
    expect(posthog.capture).toHaveBeenCalledWith("login_completed", { method: "google" });
    expect(posthog.identify).toHaveBeenCalledWith("user-1", { plan: "free" });
    expect(posthog.capture.mock.invocationCallOrder[0]).toBeLessThan(posthog.identify.mock.invocationCallOrder[0]!);
  });
});
