import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { request } from "node:https";
import { coinGeckoRequest } from "./coingecko-client";

const accountFields = ["plan", "rate_limit_request_per_minute", "monthly_call_credit",
  "current_total_monthly_calls", "current_remaining_monthly_calls", "api_key_monthly_call_credit",
  "api_key_current_total_monthly_calls"];

export async function coinGeckoAccountSummary() {
  const response = await coinGeckoRequest("/key", "entitlement").catch(() => null);
  const data = response?.data;
  if (!data || typeof data !== "object") return null;
  return Object.fromEntries(Object.entries(data).filter(([key, value]) =>
    accountFields.includes(key) && (typeof value === "string" || typeof value === "number")));
}

type Handshake = { status: "accepted" | "denied" | "unavailable" | "unconfigured"; httpStatus?: number };

export async function checkCoinGeckoWebSocket(): Promise<Handshake> {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) return { status: "unconfigured" };
  const key = randomBytes(16).toString("base64");
  const expected = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  return new Promise(resolve => {
    const upstream = request("https://stream.coingecko.com/v1", {
      signal: AbortSignal.timeout(6_000),
      headers: {
        "x-cg-pro-api-key": apiKey, Connection: "Upgrade", Upgrade: "websocket",
        "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": key,
      },
    });
    upstream.on("upgrade", (response, socket) => {
      socket.destroy();
      resolve({ status: response.statusCode === 101 && response.headers["sec-websocket-accept"] === expected
        ? "accepted" : "unavailable", httpStatus: response.statusCode });
    });
    upstream.on("response", response => {
      response.destroy();
      const httpStatus = response.statusCode;
      resolve({ status: httpStatus === 401 || httpStatus === 403 ? "denied" : "unavailable", httpStatus });
    });
    upstream.on("error", () => resolve({ status: "unavailable" }));
    upstream.end();
  });
}
