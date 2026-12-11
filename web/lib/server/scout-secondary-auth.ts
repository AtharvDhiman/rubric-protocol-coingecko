import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { SCOUT_CLOCK_PERIOD_MS, type ScoutTrigger } from "@/lib/scout-clock";

const minute = 60_000;
const secondaryOffset = 12 * minute;

export function authenticateSecondaryClock(
  authorization: string | null,
  secret = process.env.SCOUT_WORKER_SECRET,
  now = Date.now(),
): ScoutTrigger | null {
  if (!secret || secret.length < 32) return null;
  const match = authorization?.match(/^Rubric-Scout (\d{13})\.([a-f0-9]{64})$/);
  if (!match) return null;
  const time = Number(match[1]);
  if (time > now + minute || now - time > 20 * minute ||
      time % SCOUT_CLOCK_PERIOD_MS !== secondaryOffset) return null;
  const signed = createHmac("sha256", secret).update("rubric:scout:clock:v1:" + time).digest();
  if (!timingSafeEqual(signed, Buffer.from(match[2], "hex"))) return null;
  return { id: "secondary:" + time, source: "secondary-clock", expectedAt: new Date(time) };
}
