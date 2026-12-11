import path from "node:path";
import type { NextConfig } from "next";
import { rpcUrl } from "./lib/env";

const rpc = new URL(rpcUrl());
const socket = new URL(rpc);
socket.protocol = rpc.protocol === "https:" ? "wss:" : "ws:";
// @solana/web3.js uses the adjacent WebSocket port for explicit RPC ports.
if (rpc.port) socket.port = String(Number(rpc.port) + 1);

const policy = [
  "default-src 'self'",
  "base-uri 'none'",
  "script-src-attr 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  ["connect-src 'self'", rpc.origin, socket.origin].join(" ") + (process.env.NODE_ENV === "development" ? " http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*" : ""),
  "frame-src 'self' https://connect.solflare.com",
  "worker-src 'self' blob:",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: policy },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
  turbopack: {
    // The repo root has its own package-lock.json for the Anchor integration
    // tests, so Turbopack finds two lockfiles and guesses wrong about which
    // directory is the project root. Pin it to web/.
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
