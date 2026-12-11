import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";

const supported = {
  price: { name: "OnchainSimpleTokenPrice", kind: "token" },
  trade: { name: "OnchainTrade", kind: "pool" },
  candle: { name: "OnchainOHLCV", kind: "pool" },
  event: { name: "OnchainNewToken", kind: "network" },
};

const eventTypes = ["launchpad_new", "launchpad_graduated", "dex_new"];
const address = (value) => {
  if (typeof value !== "string" || value.length < 32 || value.length > 44) return false;
  try { return new PublicKey(value).toBase58() === value; } catch { return false; }
};
const positiveNumber = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
const signature = value => {
  if (typeof value !== "string" || value.length < 64 || value.length > 89) return false;
  try { return bs58.decode(value).length === 64; } catch { return false; }
};

export function streamSelection(env) {
  const addresses = raw => [...new Set((raw || "").split(/[,\s]+/).filter(Boolean))].slice(0, 8);
  const tokens = addresses(env.COINGECKO_STREAM_TOKENS);
  const pools = addresses(env.COINGECKO_STREAM_POOLS);
  if (![...tokens, ...pools].every(address)) throw new Error("Invalid Solana stream subscription.");
  return {
    tokens: new Set(tokens),
    pools: new Set(pools),
    newTokens: env.COINGECKO_STREAM_DISCOVERY === "true",
  };
}

export function subscriptionPlan({tokens, pools, newTokens}) {
  const format = items => Array.from(items, item => "solana:" + item);
  return new Map([
    ...(tokens.size ? [[supported.price.name,
      { "network_id:token_addresses": format(tokens), action: "set_tokens" }]] : []),
    ...(pools.size ? [
      [supported.trade.name, { "network_id:pool_addresses": format(pools), action: "set_pools" }],
      [supported.candle.name, { "network_id:pool_addresses": format(pools), interval: "1m", token: "base", action: "set_pools" }],
    ] : []),
    ...(newTokens ? [[supported.event.name, { network_ids: ["solana"], event_types: eventTypes, action: "set_filter" }]] : []),
  ]);
}

export function normalizeMarketEvent(raw, selection, receivedAt = Date.now()) {
  if (!raw || raw.n !== "solana" || !Number.isSafeInteger(raw.t) || raw.t <= 0) return null;
  const providerAt = raw.c === "G2" ? raw.t : raw.t * 1000;
  if (providerAt > receivedAt + 30_000 || receivedAt - providerAt > 10 * 60_000) return null;
  let channel, subject, evidence, key;
  if (raw.c === "G1" && selection.tokens.has(raw.ta) && positiveNumber(raw.p)) {
    channel = "price";
    subject = raw.ta;
    evidence = { priceUsd: raw.p, pool: address(raw.pa) ? raw.pa : null,
      reserveUsd: positiveNumber(raw.r) ? raw.r : null,
      totalReserveUsd: positiveNumber(raw.tr) ? raw.tr : null };
  } else if (raw.c === "G2" && selection.pools.has(raw.pa) && signature(raw.tx) &&
    ["b", "s"].includes(raw.ty) && positiveNumber(raw.pu) && positiveNumber(raw.vo)) {
    channel = "trade";
    subject = raw.pa;
    evidence = { transaction: raw.tx, side: raw.ty === "b" ? "buy" : "sell", priceUsd: raw.pu, volumeUsd: raw.vo };
    key = [channel, subject, raw.tx, raw.ty, raw.pu, raw.vo];
  } else if (raw.ch === "G3" && selection.pools.has(raw.pa) && raw.i === "1m" && raw.to === "base" &&
    [raw.o, raw.h, raw.l, raw.c, raw.v].every(positiveNumber) &&
    raw.l <= Math.min(raw.o, raw.c) && raw.h >= Math.max(raw.o, raw.c)) {
    channel = "candle";
    subject = raw.pa;
    evidence = { open: raw.o, high: raw.h, low: raw.l, close: raw.c, volumeUsd: raw.v, interval: "1m", partial: true };
  } else if (raw.c === "G4" && selection.newTokens && address(raw.ta) && eventTypes.includes(raw.ty)) {
    channel = "event";
    subject = raw.ta;
    evidence = { type: raw.ty, pool: address(raw.pa) ? raw.pa : null };
    key = [channel, subject, raw.ty];
  } else return null;
  const id = createHash("sha256").update(JSON.stringify(key ?? [channel, subject, providerAt, evidence])).digest("hex");
  return { id, channel, subject, providerAt: new Date(providerAt).toISOString(),
    receivedAt: new Date(receivedAt).toISOString(), evidence };
}

export function streamProtocol(selection, send, onEvent, onReject) {
  const plans = subscriptionPlan(selection);
  const confirmed = new Set();
  let subscribed = false;
  return input => {
    let payload;
    try { payload = JSON.parse(input.toString()); } catch { return; }
    if (!payload || typeof payload !== "object") return;
    if (payload.type === "welcome" && !subscribed) {
      subscribed = true;
      for (const channel of plans.keys()) send({ command: "subscribe", identifier: JSON.stringify({ channel }) });
      return;
    }
    if (payload.type === "confirm_subscription" || payload.type === "reject_subscription") {
      let channel;
      try { channel = JSON.parse(payload.identifier).channel; } catch { return; }
      if (!plans.has(channel)) return;
      if (payload.type === "reject_subscription") { onReject(channel); return; }
      if (!confirmed.has(channel)) {
        confirmed.add(channel);
        send({ command: "message", identifier: payload.identifier, data: JSON.stringify(plans.get(channel)) });
      }
      return;
    }
    const event = normalizeMarketEvent(payload.message ?? payload, selection);
    if (event && confirmed.has(supported[event.channel].name)) onEvent(event);
  };
}
