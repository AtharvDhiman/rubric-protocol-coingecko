import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { proxy } from "../proxy";

it("sets a new private nonce per document and passes it to the renderer", () => {
  const request = new NextRequest("https://rubric.example/review", { headers: { "x-nonce": "client-input" } });
  const first = proxy(request);
  const second = proxy(request);
  const csp = first.headers.get("Content-Security-Policy") ?? "";
  const nonce = csp.match(/'nonce-([A-Za-z0-9+/=]+)'/)?.[1];

  expect(nonce).toHaveLength(24);
  expect(first.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
  expect(first.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
  expect(second.headers.get("Content-Security-Policy")).not.toContain(`nonce-${nonce}`);
  expect(first.headers.get("Cache-Control")).toBe("private, no-store");
  expect(csp).toContain(`style-src 'self' 'nonce-${nonce}'`);
  expect(csp).toContain("style-src-attr 'unsafe-inline'");
  expect(csp).toContain("frame-src 'self' https://connect.solflare.com");
  expect(csp.indexOf("script-src ")).toBeLessThan(csp.indexOf("script-src-attr "));
  expect(csp.split("; ").find(directive => directive.startsWith("script-src "))).not.toContain("'unsafe-inline'");
});
