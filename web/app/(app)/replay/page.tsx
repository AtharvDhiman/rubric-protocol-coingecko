"use client";

import { useState } from "react";
import type { replayDailyCloses } from "@/lib/market-replay";

type ReplayReport = ReturnType<typeof replayDailyCloses> & { endpoint: string; retrievedAt: string; through: string; threshold: number };
export default function ReplayPage() {
  const [report, setReport] = useState<ReplayReport>();
  const [download, setDownload] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return <article className="app-stack">
    <header className="app-intro"><h1 className="page-title">Policy replay</h1>
      <p className="page-lede">Replay a USD closing-price threshold against completed daily CoinGecko candles.</p>
      <p>Historical calculations use trading candles only. Holder and authority histories are unavailable in this replay.</p>
    </header>
    <form className="app-card scout-metrics" onSubmit={async event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const params = new URLSearchParams([...values.entries()].filter(([,value]) => Boolean(value)) as string[][]);
      const url = `/api/scout/replay?${params}`;
      setBusy(true); setError(""); setReport(undefined);
      try {
        const response = await fetch(url);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setReport(data); setDownload(url);
      } catch (failure) { setError(failure instanceof Error ? failure.message : "Replay unavailable."); }
      finally { setBusy(false); }
    }}>
      <label>Solana mint <input className="app-input" name="mint" defaultValue="8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump" required /></label>
      <label>Days (1–90) <input className="app-input" name="days" type="number" min="1" max="90" defaultValue="30" required /></label>
      <label>Minimum USD close <input className="app-input" name="threshold" type="number" step="any" min="0.0000000001" defaultValue="0.001" required /></label>
      <label>Through UTC date <input className="app-input" name="through" type="date" /></label>
      <button className="btn" disabled={busy}>{busy ? "Loading candles…" : "Evaluate historical closes"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {report && <section className="app-card">
      <h2>Historical result</h2>
      <p>{report.daily.length} completed candles through {report.through} · {report.missingDays} missing days · {report.thresholdCrossings} crossings.
        {report.dailyVolatilityPct !== null && ` Daily return standard deviation ${report.dailyVolatilityPct.toFixed(2)}%.`}</p>
      <p><a href="https://www.coingecko.com/en/api/">CoinGecko API</a> · Source retrieved {report.retrievedAt} · <a href={download}>JSON report</a></p>
      <table style={{ width: "100%" }}><thead><tr><th>UTC day</th><th>USD close</th><th>Threshold result</th></tr></thead>
      <tbody>{report.daily.map(day => <tr key={day.date}><td>{day.date}</td><td>{day.close}</td><td>{day.atOrAbove ? "At or above" : "Below"}{day.crossing ? " · crossed" : ""}</td></tr>)}</tbody></table>
    </section>}
  </article>;
}
