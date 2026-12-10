"use client";

import Link from "next/link";
import { TokenEvidencePanel } from "@/components/TokenEvidencePanel";
import type { TokenEvidence } from "@/lib/research-evidence";
import { useState, useSyncExternalStore } from "react";
import { reviewPolicy, type ResearchPolicy } from "@/lib/research-policy";

type Report = {
  evidence?: TokenEvidence;
  authorities: {
    mintAuthority: string | null;
    freezeAuthority: string | null;
    slot: number;
    sourceUrl: string;
    observedAt: string;
  } | null;
  token: { mint: string; name: string | null; symbol: string | null; priceUsd: number | null; marketCapUsd: number | null; fdvUsd: number | null; liquidityUsd: number | null; volume24hUsd: number | null; priceChange24h: number | null };
  pools: Array<{ address: string; name: string; reserveUsd: number | null; volume24hUsd: number | null; sourceUrl: string }>;
  riskFlags: string[];
  sources: Array<{ label: string; url: string }>;
  attribution: string;
  fetchedAt: string;
};

const DEMO_MINTS = [
  "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump",
  "So11111111111111111111111111111111111111112",
];

function readMinimum(value: string) {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

const watchKey = "rubric-research-watchlist";
const mintPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 8 });
const money = (value: number | null) => value === null ? "Unavailable" : usd.format(value);
const button = { border: "1px solid var(--input-rule)", padding: "6px 12px" };

function readWatchlist() {
  try { return localStorage.getItem(watchKey) ?? "[]"; }
  catch { return "[]"; }
}

function subscribe(listener: () => void) {
  window.addEventListener(watchKey, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(watchKey, listener);
    window.removeEventListener("storage", listener);
  };
}

function parseWatchlist(raw: string): string[] {
  try {
    const items: unknown = JSON.parse(raw);
    return Array.isArray(items)
      ? [...new Set(items.filter((item): item is string => typeof item === "string" && mintPattern.test(item)))].slice(0, 5)
      : [];
  } catch { return []; }
}

export default function ResearchPage() {
  const [input, setInput] = useState("");
  const [reports, setReports] = useState<Report[]>([]);
  const [selected, setSelected] = useState("");
  const [minimum, setMinimum] = useState("25000");
  const [volume, setVolume] = useState("10000");
  const [requireRevokedAuthorities, setRequireRevokedAuthorities] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const watchlist = parseWatchlist(useSyncExternalStore(subscribe, readWatchlist, () => "[]"));
  const active = reports.find(report => report.token.mint === selected) ?? reports[0];
  const threshold = readMinimum(minimum);
  const policy: ResearchPolicy = { minimumReserve: threshold, minimumVolume: readMinimum(volume), requireRevokedAuthorities };
  const checks = active ? reviewPolicy(policy, {
    reserve: active.token.liquidityUsd,
    volume: active.token.volume24hUsd,
    marketUrl: `https://www.geckoterminal.com/solana/tokens/${active.token.mint}`,
    chainUrl: `https://explorer.solana.com/address/${active.token.mint}`,
    authorities: active.authorities,
  }) : [];

  function reserveCheck(value: number | null) {
    if (threshold === null) return "Check off";
    if (value === null) return "Reserve unavailable";
    return value < threshold ? "Below minimum" : "Meets minimum";
  }

  function saveWatchlist(mints: string[]) {
    try {
      localStorage.setItem(watchKey, JSON.stringify(mints));
      window.dispatchEvent(new Event(watchKey));
    } catch { setNotice("This browser could not save the watchlist."); }
  }

  async function research(mints: string[]) {
    if (busy) return;
    if (mints.length === 0 || mints.length > 5 || mints.some(mint => !mintPattern.test(mint))) {
      setErrors(["Enter one to five Solana mint addresses separated by spaces or commas."]);
      return;
    }

    setBusy(true);
    setErrors([]);
    setNotice("");
    setReports([]);
    try {
      const outcomes = await Promise.allSettled(mints.map(async mint => {
        const response = await fetch(`/api/research?mint=${encodeURIComponent(mint)}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Lookup failed.");
        return data as Report;
      }));
      const successful: Report[] = [];
      const failed: string[] = [];
      outcomes.forEach((outcome, index) => {
        if (outcome.status === "fulfilled") successful.push(outcome.value);
        else failed.push(`${mints[index]}: ${outcome.reason instanceof Error ? outcome.reason.message : "Lookup failed."}`);
      });
      setReports(successful);
      setErrors(failed);
    } finally { setBusy(false); }
  }

  async function copyReport(report: Report) {
    const { token, pools, sources, fetchedAt, riskFlags } = report;
    const lines = [
      `${token.name ?? "Token"} (${token.mint})`,
      `Price: ${money(token.priceUsd)}`,
      `Reported reserve: ${money(token.liquidityUsd)}`,
      `24h volume: ${money(token.volume24hUsd)}`,
      `Market cap: ${money(token.marketCapUsd)}`,
      `FDV: ${money(token.fdvUsd)}`,
      `Reserve threshold: ${threshold === null ? "Off" : money(threshold)} (${reserveCheck(token.liquidityUsd)})`,
      ...checks.map(check => `${check.rule}: ${check.state} (${check.value}). Source: ${check.sourceUrl}`),
      ...(report.evidence?.history ? [`Daily closing prices (UTC, USD): ${report.evidence.history.days.map(day => `${new Date(day.timestamp * 1000).toISOString().slice(0, 10)} ${day.closeUsd}`).join(", ")}. Source: ${report.evidence.history.sourceUrl}`] : []),
      ...(report.evidence?.holders ? [`Supply share across ${report.evidence.holders.entries.length} returned top addresses: ${report.evidence.holders.sharePercent.toFixed(4)}%. Source: ${report.evidence.holders.sourceUrl}`] : []),
      ...riskFlags,
      ...pools.map(pool => `${pool.name}: ${money(pool.reserveUsd)} reserve; ${pool.sourceUrl}`),
      ...sources.map(source => `${source.label}: ${source.url}`),
      report.attribution,
      `Fetched: ${fetchedAt}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setNotice("Report copied.");
    } catch { setNotice("Clipboard access is unavailable in this browser."); }
  }

  async function downloadEvidence(report: Report) {
    try {
      const payload = JSON.stringify({ version: 1, report, policy, checks });
      const bytes = new TextEncoder().encode(payload);
      const input = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(input).set(bytes);
      const digest = await crypto.subtle.digest("SHA-256", input);
      const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      const file = new Blob([JSON.stringify({ sha256, payload }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rubric-evidence-${report.token.mint}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Evidence exported with a SHA-256 checksum.");
    } catch {
      setNotice("Could not export the evidence file in this browser.");
    }
  }

  return (
    <section style={{ maxWidth: 960, margin: "0 auto", overflowWrap: "anywhere" }}>
      <p className="label">CoinGecko / Solana</p>
      <h1 style={{ fontSize: 38 }}>Token due diligence</h1>
      <p>Compare up to five Solana token mints and inspect the pools behind the reported liquidity.</p>
      <form onSubmit={event => {
        event.preventDefault();
        void research([...new Set(input.trim().split(/[\s,]+/).filter(Boolean))]);
      }} style={{ display: "grid", gap: 8, margin: "20px 0" }}>
        <label htmlFor="mint">Solana mint addresses (separate with spaces or commas)</label>
        <textarea id="mint" rows={3} maxLength={300} value={input} onChange={event => setInput(event.target.value)} style={{ border: "1px solid var(--input-rule)", padding: 12 }} required />
        <div><button type="submit" disabled={busy} style={button}>{busy ? "Fetching data..." : "Analyze mints"}</button></div>
      </form>
      <button type="button" style={button} disabled={busy} onClick={() => {
        setInput(DEMO_MINTS.join(", "));
        void research(DEMO_MINTS);
      }}>Try a long-tail token vs SOL</button>
      <fieldset style={{ margin: "22px 0", padding: 12, display: "grid", gap: 10, border: "1px solid var(--hairline)" }}>
      <legend>Screening policy</legend>
      <label>Minimum reported reserve (USD){" "}
        <input type="number" min="0" value={minimum} onChange={event => setMinimum(event.target.value)} style={{ border: "1px solid var(--input-rule)", padding: 4 }} />
      </label>
      <label>Minimum 24h volume (USD){" "}
        <input type="number" min="0" value={volume} onChange={event => setVolume(event.target.value)} style={{ border: "1px solid var(--input-rule)", padding: 4 }} />
      </label>
      <label><input type="checkbox" checked={requireRevokedAuthorities} onChange={event => setRequireRevokedAuthorities(event.target.checked)} /> Require revoked mint and freeze authorities</label>
      </fieldset>
      <section style={{ margin: "22px 0" }}>
        <h2>Watchlist</h2>
        <p>Saved in this browser. Refresh to look up the latest snapshots.</p>
        {watchlist.length > 0 && <>
          <ul>{watchlist.map(mint => <li key={mint}><code>{mint}</code>{" "}
            <button type="button" style={button} aria-label={`Remove ${mint}`} onClick={() => saveWatchlist(watchlist.filter(item => item !== mint))}>Remove</button>
          </li>)}</ul>
          <button type="button" style={button} disabled={busy} onClick={() => void research(watchlist)}>Refresh watchlist</button>
        </>}
      </section>
      {errors.length > 0 && <ul role="alert">{errors.map(error => <li key={error}>{error}</li>)}</ul>}
      {reports.length > 0 && <p>Market data by <a href="https://www.coingecko.com/en/api/">CoinGecko API</a>.</p>}
      {reports.length > 1 && <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", textAlign: "left" }}>
          <caption>Token comparison</caption>
          <thead><tr>{["Token", "Price", "Reserve", "24h volume", "Reserve check"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{reports.map(({ token }) => <tr key={token.mint}>
            <th scope="row"><button type="button" style={button} aria-pressed={active?.token.mint === token.mint} onClick={() => { setSelected(token.mint); setNotice(""); }}>{token.symbol ?? token.mint.slice(0, 8)}</button></th>
            <td>{money(token.priceUsd)}</td><td>{money(token.liquidityUsd)}</td><td>{money(token.volume24hUsd)}</td><td>{reserveCheck(token.liquidityUsd)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {active && <article style={{ marginTop: 24, borderTop: "2px solid var(--border)", paddingTop: 18 }}>
        <h2>{active.token.name ?? "Token"} {active.token.symbol && `(${active.token.symbol})`}</h2>
        <code>{active.token.mint}</code>
        <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12, margin: "16px 0" }}>
          {[
            ["Price", money(active.token.priceUsd)],
            ["Reported reserve", money(active.token.liquidityUsd)],
            ["24h volume", money(active.token.volume24hUsd)],
            ["Market cap", money(active.token.marketCapUsd)],
            ["FDV", money(active.token.fdvUsd)],
            ["Top pool 24h change", active.token.priceChange24h === null ? "Unavailable" : `${active.token.priceChange24h.toFixed(2)}%`],
          ].map(([label, value]) => <div key={label} style={{ borderTop: "1px solid var(--hairline)", paddingTop: 8 }}><dt>{label}</dt><dd><strong>{value}</strong></dd></div>)}
        </dl>
        <TokenEvidencePanel evidence={active.evidence} />
        <h3>Screening findings</h3>
        <ul>
          {checks.map(check => <li key={check.rule} style={{ marginBottom: 8 }}>
            <strong>{check.rule}</strong> · {check.state} · {check.value}{" "}
            <a href={check.sourceUrl}>Source</a>
          </li>)}
        </ul>
        {active.authorities
          ? <p>Authorities read from Solana mainnet at finalized slot {active.authorities.slot.toLocaleString()}.</p>
          : <p>Solana authority data unavailable. CoinGecko market data is shown independently.</p>}
        {active.riskFlags.length > 0 && <ul>{active.riskFlags.map(flag => <li key={flag}>{flag}</li>)}</ul>}
        <h3>Top pools</h3>
        {active.pools.length ? <ul>{active.pools.map(pool => <li key={pool.address}>
          <a href={pool.sourceUrl}>{pool.name}</a> · {money(pool.reserveUsd)} reserve · {money(pool.volume24hUsd)} volume (24h)
        </li>)}</ul> : <p>No pool details supplied by CoinGecko.</p>}
        <h3>Sources</h3>
        <ul>{active.sources.map(source => <li key={source.url}><a href={source.url}>{source.label}</a></li>)}</ul>
        <p>Data by <a href="https://www.coingecko.com/en/api/">CoinGecko API</a>. Fetched at {new Date(active.fetchedAt).toLocaleString()}.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" style={button} onClick={() => void downloadEvidence(active)}>Download evidence JSON</button>
          <button type="button" style={button} onClick={() => void copyReport(active)}>Copy source-linked report</button>
          <button type="button" style={button} disabled={watchlist.includes(active.token.mint) || watchlist.length >= 5} onClick={() => saveWatchlist([...watchlist, active.token.mint])}>
            {watchlist.includes(active.token.mint) ? "Saved" : watchlist.length >= 5 ? "Watchlist full" : "Save to watchlist"}
          </button>
          <Link style={button} href={`/create?marketMint=${encodeURIComponent(active.token.mint)}`}>Draft market-backed task</Link>
        </div>
      </article>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

