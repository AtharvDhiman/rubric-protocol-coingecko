"use client";

import { useState } from "react";
import Link from "next/link";

type Research = {
  token: {
    mint: string; name: string | null; symbol: string | null; image: string | null;
    priceUsd: number | null; marketCapUsd: number | null; fdvUsd: number | null;
    liquidityUsd: number | null; volume24hUsd: number | null; priceChange24h: number | null;
    poolAddress: string | null; poolName: string | null; tokenCreatedAt: string | null;
  };
  riskFlags: string[];
  sources: Array<{ label: string; url: string }>;
  attribution: string;
  fetchedAt: string;
};

const money = (n: number | null) => n === null ? "Unavailable" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 1 ? 8 : 0 }).format(n);
const ratio = (n: number | null) => n === null ? "Unavailable" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

export default function ResearchPage() {
  const [mint, setMint] = useState("");
  const [result, setResult] = useState<Research | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function research(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch(`/api/research?mint=${encodeURIComponent(mint.trim())}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Research request failed.");
      setResult(body as Research);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Research request failed.");
    } finally { setBusy(false); }
  }

  return (
    <section style={{ maxWidth: 860, margin: "0 auto" }}>
      <p className="label" style={{ color: "var(--accent)" }}>COINGECKO � SOLANA ONCHAIN DATA</p>
      <h1 style={{ fontSize: 40, lineHeight: 1.1, letterSpacing: "-0.04em", margin: "12px 0" }}>Token due diligence</h1>
      <p style={{ maxWidth: 680, color: "var(--text-2)", lineHeight: 1.65 }}>
        Look up a Solana mint and get a source-linked snapshot of price, valuation, liquidity and volume. The agent flags missing or unusual data so you can verify it before acting.
      </p>

      <form onSubmit={research} style={{ display: "flex", gap: 12, margin: "28px 0 12px", flexWrap: "wrap" }}>
        <label htmlFor="mint" className="sr-only">Solana token mint address</label>
        <input id="mint" value={mint} onChange={e => setMint(e.target.value)} placeholder="Paste Solana token mint address" required
          style={{ flex: "1 1 460px", minWidth: 0, padding: "14px 16px", background: "var(--sunk)", border: "1px solid var(--input-rule)", color: "var(--text)", fontFamily: "var(--mono, monospace)" }} />
        <button type="submit" disabled={busy} style={{ padding: "12px 20px", border: 0, background: "var(--accent-strong)", color: "var(--raised)", fontWeight: 650, cursor: busy ? "wait" : "pointer" }}>
          {busy ? "Fetching data." : "Analyze token"}
        </button>
      </form>
      <p className="label" style={{ color: "var(--text-muted)" }}>Read-only lookup. No wallet signature or transaction is requested.</p>

      {error && <p role="alert" style={{ marginTop: 22, padding: 16, border: "2px solid var(--negative)", color: "var(--negative)" }}>{error}</p>}

      {result && <div style={{ marginTop: 32, borderTop: "2px solid var(--border)" }}>
        <div style={{ padding: "22px 0", borderBottom: "1px solid var(--hairline)", display: "flex", alignItems: "center", gap: 14 }}>
          {result.token.image && <img src={result.token.image} alt="" width={42} height={42} style={{ borderRadius: "50%" }} />}
          <div>
            <h2 style={{ margin: 0, fontSize: 25 }}>{result.token.name ?? "Unknown token"} <span style={{ color: "var(--text-muted)" }}>{result.token.symbol ? `(${result.token.symbol})` : ""}</span></h2>
            <code style={{ fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" }}>{result.token.mint}</code>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", borderLeft: "1px solid var(--hairline)", borderTop: "1px solid var(--hairline)" }}>
          {[["Price", money(result.token.priceUsd)], ["24h change", ratio(result.token.priceChange24h)], ["Market cap", money(result.token.marketCapUsd)], ["Fully diluted value", money(result.token.fdvUsd)], ["Pool liquidity", money(result.token.liquidityUsd)], ["24h volume", money(result.token.volume24hUsd)]].map(([label, value]) =>
            <div key={label} style={{ padding: 16, borderRight: "1px solid var(--hairline)", borderBottom: "1px solid var(--hairline)" }}><p className="label" style={{ margin: "0 0 8px", color: "var(--text-muted)" }}>{label}</p><strong style={{ fontSize: 19 }}>{value}</strong></div>
          )}
        </div>

        <div style={{ padding: "22px 0", borderBottom: "1px solid var(--hairline)" }}>
          <h3 style={{ marginTop: 0 }}>Agent findings</h3>
          {result.riskFlags.length ? <ul style={{ paddingLeft: 20, lineHeight: 1.7 }}>{result.riskFlags.map(flag => <li key={flag}>{flag}</li>)}</ul> : <p>No configured liquidity or volume warning was triggered. This is not a safety certification.</p>}
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Automated screening uses reported metrics only; it does not prove token legitimacy or predict price.</p>
        </div>

        <div style={{ padding: "20px 0" }}>
          <h3 style={{ marginTop: 0 }}>Sources</h3>
          <ul style={{ paddingLeft: 20, lineHeight: 1.8 }}>{result.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.label} ?</a></li>)}</ul>
          <p className="label" style={{ color: "var(--text-muted)" }}>{result.attribution} Fetched {new Date(result.fetchedAt).toLocaleString()}.</p>
          <button type="button" onClick={async () => {
            const t = result.token;
            const report = [
              `Token due diligence: ${t.name ?? "Unknown token"} ${t.symbol ? `(${t.symbol})` : ""}`,
              `Solana mint: ${t.mint}`,
              `Price USD: ${money(t.priceUsd)}`,
              `24h change: ${ratio(t.priceChange24h)}`,
              `Market cap: ${money(t.marketCapUsd)}`,
              `FDV: ${money(t.fdvUsd)}`,
              `Pool liquidity: ${money(t.liquidityUsd)}`,
              `24h volume: ${money(t.volume24hUsd)}`,
              `Findings: ${result.riskFlags.length ? result.riskFlags.join("; ") : "No configured liquidity or volume warning triggered; this is not a safety certification."}`,
              ...result.sources.map(source => `${source.label}: ${source.url}`),
              result.attribution,
              `Fetched: ${result.fetchedAt}`,
            ].join("\n");
            try {
              await navigator.clipboard.writeText(report);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1800);
            } catch {
              setError("Clipboard access is unavailable in this browser. You can still use the source links above.");
            }
          }} style={{ padding: "10px 14px", background: "transparent", border: "1px solid var(--input-rule)", color: "var(--text)", cursor: "pointer" }}>
            {copied ? "Report copied" : "Copy source-linked report"}
          </button>
        </div>

        <div style={{ padding: "18px 0", borderTop: "1px solid var(--hairline)" }}>
          <p style={{ color: "var(--text-2)", lineHeight: 1.6 }}>Need a deeper, verifiable review? Create a Rubric task with a `COINGECKO_TOKEN:{result.token.mint}` clause marker. The judge will fetch a fresh snapshot at ruling time; bounty criteria and settlement use Solana escrow.</p>
          <Link href="/create" style={{ display: "inline-block", padding: "12px 16px", background: "var(--accent-strong)", color: "var(--raised)", textDecoration: "none", fontWeight: 650 }}>Create a market-backed task </Link>
        </div>
      </div>}
    </section>
  );
}

