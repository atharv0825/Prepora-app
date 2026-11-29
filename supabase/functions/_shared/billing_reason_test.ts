// What ProviderError.reason lets into the logs.
import { ProviderError } from "./billing.ts";

function assertEquals(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`actual:   ${actual}\nexpected: ${expected}`);
}

Deno.test("reason: Razorpay's code, field and description, without emails or long numbers", () => {
  const body = JSON.stringify({
    error: { code: "BAD_REQUEST_ERROR", field: "start_at", reason: "NA", description: "Bad value for asha@example.com 9876543210" },
  });
  assertEquals(new ProviderError("razorpay", 400, body).reason, "BAD_REQUEST_ERROR | start_at | Bad value for [email] [number]");
});

Deno.test("reason: Paddle's detail; empty when the body isn't JSON", () => {
  const body = JSON.stringify({ error: { code: "bad_request", detail: "Invalid request." }, meta: { customer: "x" } });
  assertEquals(new ProviderError("paddle", 400, body).reason, "bad_request | Invalid request.");
  assertEquals(new ProviderError("razorpay", 502, "<html>").reason, "");
});
