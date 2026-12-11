"use client";

import Link from "next/link";
import { TokenEvidencePanel } from "@/components/TokenEvidencePanel";
import { MarketRiskIntelligence } from "@/components/MarketRiskIntelligence";
import type { RiskIndicator } from "@/lib/market-risk";
import type { TokenEvidence } from "@/lib/research-evidence";
import { useState, useSyncExternalStore } from "react";
import { reviewPolicy, type ResearchPolicy } from "@/lib/research-policy";
import { monitoringLink } from "@/lib/scout-templates";
import type { summarizePoolReserves } from "@/lib/pool-coverage";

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
  poolCoverage?: ReturnType<typeof summarizePoolReserves>;
  riskFlags: string[];
  indicators?: RiskIndicator[];
  sources: Array<{ label: string; url: string }>;
  attribution: string;
  fetchedAt: string;
  sourcePlan?: "pro" | "demo";
  delivery?: "fresh-rest" | "cached-rest" | "shared-rest";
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
      ...(report.poolCoverage?.reserveUsd == null ? [] : [
        `Measured reserves in ${report.poolCoverage.counted} of ${report.poolCoverage.listed} returned pools: ${money(report.poolCoverage.reserveUsd)}.`,
      ]),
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
    <article className="app-research-links">
      <header className="app-intro">
        <p className="label">CoinGecko / Solana</p>
        <h1 className="page-title">Token due diligence</h1>
        <p className="page-lede">Compare up to five Solana token mints and inspect the pools behind the reported liquidity.</p>
      </header>

      <div className="app-split app-split--draft">
        <section className="app-card" aria-labelledby="research-mints">
          <h2 id="research-mints" className="app-card-heading">Compare token mints</h2>
          <form className="app-research-form" onSubmit={event => {
            event.preventDefault();
            void research([...new Set(input.trim().split(/[\s,]+/).filter(Boolean))]);
          }}>
            <label htmlFor="mint" className="app-small-note">Solana mint addresses, separated by spaces or commas</label>
            <textarea id="mint" rows={3} maxLength={300} value={input} onChange={event => setInput(event.target.value)} className="field" required />
            <div className="app-form-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Fetching data..." : "Analyze mints"}</button>
              <button type="button" className="btn" disabled={busy} onClick={() => {
                setInput(DEMO_MINTS.join(", "));
                void research(DEMO_MINTS);
              }}>Try a long-tail token vs SOL</button>
            </div>
          </form>
        </section>

        <section className="app-card app-card--tint" aria-labelledby="screening-policy">
          <h2 id="screening-policy" className="app-card-heading">Screening policy</h2>
          <div className="app-policy-fields">
            <label className="app-small-note">Minimum reported reserve (USD)
              <input type="number" min="0" className="field" value={minimum} onChange={event => setMinimum(event.target.value)} />
            </label>
            <label className="app-small-note">Minimum 24h volume (USD)
              <input type="number" min="0" className="field" value={volume} onChange={event => setVolume(event.target.value)} />
            </label>
          </div>
          <label className="app-policy-toggle"><input type="checkbox" checked={requireRevokedAuthorities} onChange={event => setRequireRevokedAuthorities(event.target.checked)} /> Require revoked mint and freeze authorities</label>
        </section>
      </div>

      {errors.length > 0 && <ul className="app-form-errors" role="alert">{errors.map(error => <li key={error}>{error}</li>)}</ul>}
      {reports.length > 1 && (
        <section className="app-card app-card-block" aria-labelledby="comparison-title">
          <h2 id="comparison-title" className="app-card-heading">Token comparison</h2>
          <div className="app-research-table" tabIndex={0} role="region" aria-label="Token comparison table">
            <table aria-labelledby="comparison-title">
              <thead><tr>{["Token", "Price", "Reserve", "24h volume", "Reserve check"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{reports.map(({ token }) => <tr key={token.mint}>
                <th scope="row"><button type="button" className="btn" aria-pressed={active?.token.mint === token.mint} onClick={() => { setSelected(token.mint); setNotice(""); }}>{token.symbol ?? token.mint.slice(0, 8)}</button></th>
                <td>{money(token.priceUsd)}</td><td>{money(token.liquidityUsd)}</td><td>{money(token.volume24hUsd)}</td><td>{reserveCheck(token.liquidityUsd)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className="app-small-note">Market data by <a href="https://www.coingecko.com/en/api/">CoinGecko API</a>.</p>
        </section>
      )}

      {active && <section className="app-card app-card-block" aria-labelledby="selected-token">
        <h2 id="selected-token">{active.token.name ?? "Token"} {active.token.symbol && `(${active.token.symbol})`}</h2>
        <code className="data data--long">{active.token.mint}</code>
        <dl className="app-metric-grid">
          {[
            ["Price", money(active.token.priceUsd)],
            ["Reported reserve", money(active.token.liquidityUsd)],
            ["24h volume", money(active.token.volume24hUsd)],
            ["Market cap", money(active.token.marketCapUsd)],
            ["FDV", money(active.token.fdvUsd)],
            ["Top pool 24h change", active.token.priceChange24h === null ? "Unavailable" : `${active.token.priceChange24h.toFixed(2)}%`],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {active.sourcePlan === "demo" && <p role="status">CoinGecko Demo data. Some historic and holder inputs may be unavailable.</p>}
        {active.delivery && <p className="app-small-note">{active.delivery === "cached-rest" ? "Cached CoinGecko REST observation"
          : active.delivery === "shared-rest" ? "Shared in-flight CoinGecko REST observation" : "Fresh CoinGecko REST observation"}</p>}
        <MarketRiskIntelligence indicators={active.indicators ?? []} />
        <TokenEvidencePanel evidence={active.evidence} />
        <div className="app-research-sources">
          <section aria-labelledby="screening-findings">
            <h3 id="screening-findings">Screening findings</h3>
            <ul>
              {checks.map(check => <li key={check.rule}>
                <strong>{check.rule}</strong> · {check.state} · {check.value}{" "}
                <a href={check.sourceUrl}>Source</a>
              </li>)}
            </ul>
            {active.authorities
              ? <p className="app-small-note">Authorities read from Solana mainnet at finalized slot {active.authorities.slot.toLocaleString()}.</p>
              : <p className="app-small-note">Solana authority data unavailable. CoinGecko market data is shown independently.</p>}
            {active.riskFlags.length > 0 && <ul>{active.riskFlags.map(flag => <li key={flag}>{flag}</li>)}</ul>}
          </section>
          <section aria-labelledby="top-pools">
            <h3 id="top-pools">Top pools</h3>
            {active.pools.length ? <ul>{active.pools.map(pool => <li key={pool.address}>
              <a href={pool.sourceUrl}>{pool.name}</a> · {money(pool.reserveUsd)} reserve · {money(pool.volume24hUsd)} volume (24h)
            </li>)}</ul> : <p>No pool details supplied by CoinGecko.</p>}
            {active.poolCoverage && <p className="app-small-note">
              Measured reserve across {active.poolCoverage.counted} of {active.poolCoverage.listed} returned pools is {money(active.poolCoverage.reserveUsd)}.
              {active.poolCoverage.leadingSharePct !== null && <> The largest measured pool accounts for {active.poolCoverage.leadingSharePct.toFixed(1)}% of this reserve.</>}
              {" "}Coverage is limited to the verified pools returned in this lookup.
            </p>}
          </section>
          <section aria-labelledby="research-sources">
            <h3 id="research-sources">Sources</h3>
            <ul>{active.sources.map(source => <li key={source.url}><a href={source.url}>{source.label}</a></li>)}</ul>
            <p className="app-small-note">Data by <a href="https://www.coingecko.com/en/api/">CoinGecko API</a>. Fetched at {new Date(active.fetchedAt).toLocaleString()}.</p>
          </section>
        </div>
        <div className="app-form-actions">
          <Link className="btn btn-primary" href={`/create?marketMint=${encodeURIComponent(active.token.mint)}`}>Draft market-backed task</Link>
          <Link className="btn" href={monitoringLink("liquidity", { mint: active.token.mint })}>Monitor liquidity</Link>
          <button type="button" className="btn" onClick={() => void downloadEvidence(active)}>Download evidence JSON</button>
          <button type="button" className="btn" onClick={() => void copyReport(active)}>Copy source-linked report</button>
          <button type="button" className="btn" disabled={watchlist.includes(active.token.mint) || watchlist.length >= 5} onClick={() => saveWatchlist([...watchlist, active.token.mint])}>
            {watchlist.includes(active.token.mint) ? "Saved" : watchlist.length >= 5 ? "Watchlist full" : "Save to watchlist"}
          </button>
        </div>
      </section>}

      <section className="app-card app-card-block" aria-labelledby="watchlist">
        <h2 id="watchlist" className="app-card-heading">Watchlist</h2>
        <p className="app-small-note">Saved in this browser. Refresh to look up the latest snapshots.</p>
        {watchlist.length > 0 && <>
          <ul>{watchlist.map(mint => <li key={mint}><code>{mint}</code>{" "}
            <button type="button" className="btn btn-text" aria-label={`Remove ${mint}`} onClick={() => saveWatchlist(watchlist.filter(item => item !== mint))}>Remove</button>
          </li>)}</ul>
          <button type="button" className="btn" disabled={busy} onClick={() => void research(watchlist)}>Refresh watchlist</button>
        </>}
      </section>
      {notice && <p role="status" className="app-small-note app-card-block">{notice}</p>}
    </article>
  );
}

