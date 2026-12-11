import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { dispatchScout } from "./worker.mjs";

test("sends a single signed read-only dispatch for the scheduled slot", async () => {
  const key = "temporary test-only secret for the isolated worker";
  const scheduledTime = Date.parse("2026-12-11T07:12:00Z");
  const sign = createHmac("sha256", key).update("rubric:scout:clock:v1:" + scheduledTime).digest("hex");
  const calls = [];
  await dispatchScout({ scheduledTime }, { SCOUT_WORKER_SECRET: key }, async (url, request) => {
    calls.push({ url, request });
    return new Response(null, { status: 200 });
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://rubric-protocol-coingecko.vercel.app/api/cron/scout");
  assert.equal(calls[0].request.method, "POST");
  assert.equal(calls[0].request.headers.Authorization, "Rubric-Scout " + scheduledTime + "." + sign);
});
