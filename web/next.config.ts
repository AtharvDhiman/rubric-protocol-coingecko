import path from "node:path";
import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }, {
      source: "/api/:path*",
      headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" }],
    }];
  },
  turbopack: {
    // The repo root has its own package-lock.json for the Anchor integration
    // tests, so Turbopack finds two lockfiles and guesses wrong about which
    // directory is the project root. Pin it to web/.
    root: path.resolve(__dirname),
    // The package's bundled JavaScript codec has the same API and never loads its native addon.
    resolveAlias: { "bigint-buffer": "bigint-buffer/dist/browser.js" },
  },
};

export default nextConfig;
