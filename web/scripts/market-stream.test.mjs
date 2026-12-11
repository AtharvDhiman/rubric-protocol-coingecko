import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMarketEvent, streamProtocol, streamSelection, subscriptionPlan } from "./market-stream-protocol.mjs";

const token = "So11111111111111111111111111111111111111112";
const pool = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";
const selection = streamSelection({
  COINGECKO_STREAM_TOKENS: token + "," + token, COINGECKO_STREAM_POOLS: pool, COINGECKO_STREAM_DISCOVERY: "true",
});
const now = Date.now();
const price = { c: "G1", n: "solana", ta: token, t: Math.floor(now / 1000), p: 5 };

test("validates subscription identity and dates, and creates stable replay IDs", () => {
  assert.equal(selection.tokens.size, 1);
  assert.equal(subscriptionPlan(selection).size, 4);
  assert.equal(normalizeMarketEvent(price, selection, now).id, normalizeMarketEvent(price, selection, now + 10).id);
  assert.equal(normalizeMarketEvent({ ...price, n: "base" }, selection, now), null);
  assert.equal(normalizeMarketEvent({ ...price, ta: pool }, selection, now), null);
  assert.equal(normalizeMarketEvent({ ...price, t: price.t - 601 }, selection, now), null);
  assert.equal(normalizeMarketEvent({ ...price, p: Infinity }, selection, now), null);
  assert.equal(normalizeMarketEvent({ c: "G2", n: "solana", pa: pool, tx: "1".repeat(64), ty: "b", pu: 2, vo: 3, t: now },
    selection, now)?.channel, "trade");
  assert.equal(normalizeMarketEvent({ ch: "G3", n: "solana", pa: pool, i: "1m", to: "base", o: 1, h: 2, l: 1, c: 2, v: 90, t: price.t },
    selection, now)?.evidence.partial, true);
});

test("ignores data before acknowledgement, and subscribes once per connection", () => {
  const sent = [], events = [], rejected = [];
  const socket = streamProtocol(selection, item => sent.push(item), item => events.push(item), item => rejected.push(item));
  const message = value => socket(Buffer.from(JSON.stringify(value)));
  message(null);
  message(price);
  assert.equal(events.length, 0);
  message({type:"welcome"});
  message({type:"welcome"});
  assert.equal(sent.length, 4);
  const identifier = JSON.stringify({channel:"OnchainSimpleTokenPrice"});
  message({type:"confirm_subscription",identifier});
  message({type:"confirm_subscription",identifier});
  message({type:"reject_subscription",identifier:JSON.stringify({channel:"OnchainTrade"})});
  message({message:price});
  assert.equal(sent.length, 5);
  assert.equal(events.length, 1);
  assert.deepEqual(rejected, ["OnchainTrade"]);
});
