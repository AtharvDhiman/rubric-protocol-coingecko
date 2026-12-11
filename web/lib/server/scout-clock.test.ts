import { expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { clockHealth, githubClockTimes } from "@/lib/scout-clock";
import { authenticateSecondaryClock } from "./scout-secondary-auth";

const key = "a unique test-only credential that is over thirty two characters";
const time = Date.parse("2026-12-11T07:12:00Z");
const sign = (timestamp: number, secret = key) => "Rubric-Scout " + timestamp + "." +
    createHmac("sha256", secret).update("rubric:scout:clock:v1:" + timestamp).digest("hex");

it("binds the independently operated clock to one signed Scout slot", () => {
  expect(authenticateSecondaryClock(sign(time), key, time + 1000)).toEqual({
    id: "secondary:" + time, source: "secondary-clock", expectedAt: new Date(time),
  });
});

it("rejects tampering, wrong keys, wrong slots and expired credentials", () => {
  expect(authenticateSecondaryClock(sign(time, "different test-only key"), key, time)).toBeNull();
  expect(authenticateSecondaryClock(sign(time).replace(String(time), String(time + 100)), key, time)).toBeNull();
  expect(authenticateSecondaryClock(sign(time + 60_000), key, time + 60_000)).toBeNull();
  expect(authenticateSecondaryClock(sign(time), key, time + 21 * 60_000)).toBeNull();
  expect(authenticateSecondaryClock(sign(time), key, time - 61_000)).toBeNull();
  expect(authenticateSecondaryClock("Bearer " + key, key, time)).toBeNull();
});

it("separates the scheduled window from run creation and handles a prior UTC hour", () => {
  const issuedAt = Date.parse("2026-12-11T08:02:00Z") / 1000;
  expect(githubClockTimes("52 * * * *", "2026-12-11T08:00:00Z", issuedAt)).toEqual({
    queuedAt: new Date("2026-12-11T08:00:00Z"), expectedAt: new Date("2026-12-11T07:52:00Z"),
  });
  expect(githubClockTimes("12 * * * *", "2026-12-11T08:00:00Z", issuedAt)).toHaveProperty("queuedAt");
  expect(githubClockTimes("52 * * * *", "2026-12-11T08:20:00Z", issuedAt)).toEqual({});
});

it("distinguishes no evidence from recent and overdue clock dispatches", () => {
  const startedAt = new Date("2026-12-11T07:08:00Z");
  expect(clockHealth(null, new Date())).toEqual({ state: "awaiting", missed: null });
  expect(clockHealth({ startedAt }, new Date("2026-12-11T07:48:00Z"))).toEqual({ state: "observed", missed: 0 });
  expect(clockHealth({ startedAt }, new Date("2026-12-11T08:08:00Z"))).toEqual({ state: "overdue", missed: 2 });
});
