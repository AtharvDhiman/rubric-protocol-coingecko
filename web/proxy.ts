import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { rpcUrl } from "@/lib/env";

export function proxy(request: NextRequest) {
  const nonce = randomBytes(18).toString("base64");
  const rpc = new URL(rpcUrl());
  const socket = new URL(rpc);
  socket.protocol = rpc.protocol === "https:" ? "wss:" : "ws:";
  // web3.js uses the adjacent WebSocket port when an explicit RPC port is set.
  if (rpc.port) socket.port = String(Number(rpc.port) + 1);
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    // Next.js extracts the nonce from the first directive that starts with script-src.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'` + (dev ? " 'unsafe-eval'" : ""),
    "script-src-attr 'none'",
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    ["connect-src 'self'", rpc.origin, socket.origin].join(" ") +
      (dev ? " http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*" : ""),
    "frame-src 'self' https://connect.solflare.com",
    "worker-src 'self' blob:",
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!api(?:/|$)|_next/|.*\\.[^/]+$).*)"],
};
