import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";

const { connect } = vi.hoisted(() => ({ connect: vi.fn() }));
vi.mock("ws", () => ({ default: function OpenSocket() { return connect(); } }));
import { checkCoinGeckoWebSocket } from "./coingecko-entitlements";

const mint = "So11111111111111111111111111111111111111112";
function probe() {
  vi.stubEnv("COINGECKO_API_KEY", "fixture");
  const socket = Object.assign(new EventEmitter(), { send: vi.fn(), terminate: vi.fn() });
  connect.mockReturnValue(socket);
  const result = checkCoinGeckoWebSocket();
  socket.emit("open");
  return { result, socket };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("reports a validated provider event and closes the bounded connection", async () => {
  const { result, socket } = probe();
  const identifier = JSON.stringify({ channel: "OnchainSimpleTokenPrice" });
  socket.emit("message", JSON.stringify({ type: "welcome" }));
  socket.emit("message", JSON.stringify({ type: "confirm_subscription", identifier }));
  const { length } = socket.send.mock.calls;
  socket.emit("message", JSON.stringify({ message: { c: "G1", n: "solana", ta: mint, p: 100, t: Math.floor(Date.now() / 1000) } }));
  expect(length).toBe(2);
  expect(await result).toMatchObject({ status: "accepted", channelDelivery: "observed", sample: { subject: mint, channel: "price" } });
  expect(socket.terminate).toHaveBeenCalledOnce();
});

it("does not claim channel delivery after the handshake alone", async () => {
  vi.useFakeTimers();
  const { result, socket } = probe();
  await vi.advanceTimersByTimeAsync(16_000);
  expect(await result).toEqual({ status: "accepted", httpStatus: 101, channelDelivery: "no_sample" });
  expect(socket.terminate).toHaveBeenCalledOnce();
});
