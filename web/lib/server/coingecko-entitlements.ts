import "server-only";
import WebSocket from "ws";
import { streamProtocol, streamSelection } from "../../scripts/market-stream-protocol.mjs";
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

type ChannelSample = {
  channel: string;
  subject: string;
  providerAt: string;
  receivedAt: string;
  evidence: unknown;
};

type Handshake = {
  status: "accepted" | "denied" | "unavailable" | "unconfigured";
  httpStatus?: number;
  channelDelivery?: "observed" | "no_sample" | "rejected";
  sample?: ChannelSample;
};

const sampleMint = "So11111111111111111111111111111111111111112";

export async function checkCoinGeckoWebSocket(): Promise<Handshake> {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) return { status: "unconfigured" };
  return new Promise(resolve => {
    const socket = new WebSocket("wss://stream.coingecko.com/v1", {
      headers: { "x-cg-pro-api-key": apiKey },
      handshakeTimeout: 6_000,
      maxPayload: 24_000,
      perMessageDeflate: false,
    });
    let connected = false;
    let finished = false;

    function finish(result: Handshake) {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      resolve(result);
      socket.terminate();
    }

    const stopWithoutSample = () => finish(connected
      ? { status: "accepted", httpStatus: 101, channelDelivery: "no_sample" }
      : { status: "unavailable" });
    const deadline = setTimeout(stopWithoutSample, 16_000);
    const selection = streamSelection({ COINGECKO_STREAM_TOKENS: sampleMint });
    const parse = streamProtocol(
      selection,
      (payload: unknown) => socket.send(JSON.stringify(payload)),
      (sample: ChannelSample) => finish({ status: "accepted", httpStatus: 101, channelDelivery: "observed", sample }),
      () => finish({ status: "accepted", httpStatus: 101, channelDelivery: "rejected" }),
    );

    socket.on("open", () => { connected = true; });
    socket.on("message", parse);
    socket.on("unexpected-response", (_, response) => {
      const httpStatus = response.statusCode;
      response.destroy();
      finish({ status: httpStatus === 401 || httpStatus === 403 ? "denied" : "unavailable", httpStatus });
    });
    socket.on("error", stopWithoutSample);
    socket.on("close", stopWithoutSample);
  });
}
