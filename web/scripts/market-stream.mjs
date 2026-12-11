import WebSocket from "ws";
import pg from "pg";
import { setTimeout as delay } from "node:timers/promises";
import { streamProtocol, streamSelection, subscriptionPlan } from "./market-stream-protocol.mjs";

const key = process.env.COINGECKO_API_KEY;
const connectionString = process.env.STREAM_DATABASE_URL;
const selection = streamSelection(process.env);
const subscriptions = subscriptionPlan(selection).size;

if (!key || !connectionString || subscriptions === 0) {
  throw new Error("Set the provider key, scoped stream database URL and at least one subscription.");
}
const database = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000, query_timeout: 8_000 });
const lifetime = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => lifetime.abort());
let lastEventAt = null;
let status = "connecting";
let rejection = false;
let dropped = 0;
let writes = 0;
const buffer = new Map();
const newest = new Map();

function receive(event) {
  const route = event.channel + ":" + event.subject;
  const timestamp = Date.parse(event.providerAt);
  if (timestamp < (newest.get(route) ?? 0)) return;
  if (newest.size >= 256 && !newest.has(route)) newest.delete(newest.keys().next().value);
  newest.set(route, timestamp);
  if (buffer.has(event.id)) return;
  if (buffer.size >= 128) { buffer.delete(buffer.keys().next().value); dropped++; }
  buffer.set(event.id, event);
  lastEventAt = lastEventAt === null || timestamp > lastEventAt ? timestamp : lastEventAt;
}

async function flush() {
  const pending = [...buffer.values()];
  if (pending.length) {
    await database.query(
      'INSERT INTO "MarketStreamEvent" ("id","channel","subject","providerAt","receivedAt","evidence") ' +
      'SELECT id, channel, subject, "providerAt", "receivedAt", evidence FROM jsonb_to_recordset($1::jsonb) ' +
      'AS item(id text, channel text, subject text, "providerAt" timestamp, "receivedAt" timestamp, evidence jsonb) ' +
      'ON CONFLICT ("id") DO NOTHING',
      [JSON.stringify(pending)],
    );
    for (const row of pending) buffer.delete(row.id);
  }
  await database.query(
    'INSERT INTO "MarketStreamHealth" ("id","status","heartbeatAt","lastProviderAt","subscriptions","dropped") VALUES ' +
    "('coingecko',$1,CURRENT_TIMESTAMP,$2,$3,$4) ON CONFLICT (id) DO UPDATE SET " +
    '"status"=EXCLUDED."status","heartbeatAt"=EXCLUDED."heartbeatAt","lastProviderAt"=GREATEST("MarketStreamHealth"."lastProviderAt",EXCLUDED."lastProviderAt"),' +
    '"subscriptions"=EXCLUDED."subscriptions","dropped"=EXCLUDED."dropped"',
    [status, lastEventAt === null ? null : new Date(lastEventAt), subscriptions, dropped],
  );
  if (++writes % 60 === 0) {
    await database.query('DELETE FROM "MarketStreamEvent" WHERE id IN (SELECT id FROM "MarketStreamEvent" WHERE "receivedAt" < CURRENT_TIMESTAMP - INTERVAL \'48 hours\' ORDER BY "receivedAt" LIMIT 2000)');
  }
}

async function publishUntilStopped() {
  while (!lifetime.signal.aborted) {
    try { await flush(); } catch { console.error("Market stream storage unavailable."); }
    await delay(15_000, undefined, { signal: lifetime.signal }).catch(() => undefined);
  }
}

async function socketSession() {
  return new Promise(resolve => {
    rejection = false;
    const started = Date.now();
    const socket = new WebSocket("wss://stream.coingecko.com/v1", {
      headers: { "x-cg-pro-api-key": key }, handshakeTimeout: 8_000, maxPayload: 24_000,
    });
    let activeAt = started;
    const stop = () => socket.terminate();
    lifetime.signal.addEventListener("abort", stop, { once: true });
    const watchdog = setInterval(() => { if (Date.now() - activeAt > 25_000) stop(); }, 5_000);
    const parse = streamProtocol(selection, payload => socket.send(JSON.stringify(payload)),
      event => { receive(event); status = rejection ? "partial" : "receiving"; },
      () => { rejection = true; status = "partial"; });
    socket.on("open", () => { status = "subscribing"; });
    socket.on("ping", () => { activeAt = Date.now(); });
    socket.on("message", frame => { activeAt = Date.now(); parse(frame); });
    socket.on("error", () => { status = "reconnecting"; });
    socket.on("close", () => {
      clearInterval(watchdog);
      lifetime.signal.removeEventListener("abort", stop);
      resolve(Date.now() - started);
    });
  });
}
const publisher = publishUntilStopped();
let retries = 0;
try {
  while (!lifetime.signal.aborted) {
    const uptime = await socketSession();
    status = "reconnecting";
    retries = uptime > 60_000 ? 0 : Math.min(retries + 1, 8);
    const backoff = Math.min(60_000, 1000 * (2 ** retries)) * (0.85 + Math.random() * .3);
    await delay(backoff, undefined, { signal: lifetime.signal }).catch(() => undefined);
  }
} finally {
  lifetime.abort();
  await publisher;
  status = "stopped";
  await flush().catch(() => undefined);
  await database.end();
}
