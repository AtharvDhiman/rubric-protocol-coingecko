import Link from "next/link";
import { ScoutControls } from "@/components/ScoutControls";
import { ScoutRefresh } from "@/components/ScoutRefresh";
import { MarketStreamStatus } from "@/components/MarketStreamStatus";
import { ScoutEvidence, type ScoutEvidenceRow } from "@/components/ScoutEvidence";
import { explorerTxUrl } from "@/lib/env";
import { MONITORING_FOCUSES, scoutSourceFailures } from "@/lib/market-scout";
import { readScoutDashboard } from "@/lib/server/scout-dashboard";
import { isSolanaAddress } from "@/lib/server/market-pools";

export const dynamic = "force-dynamic";
export const metadata = { title: "Market Scout · Rubric" };

function nextWindow(eligible: Date, frequent: boolean) {
  const earliest = Math.max(eligible.getTime(), Date.now());
  if (frequent) {
    const period = 15 * 60_000;
    const offset = 7 * 60_000;
    return new Date(Math.ceil((earliest - offset) / period) * period + offset).toISOString();
  }
  const window = new Date(earliest);
  window.setUTCHours(7, 0, 0, 0);
  if (window.getTime() < earliest) window.setUTCDate(window.getUTCDate() + 1);
  return window.toISOString();
}

function utcDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? date : undefined;
}

function heartbeatStatus(heartbeat?: { startedAt: Date; completedAt: Date | null } | null) {
  if (!heartbeat) return "Awaiting a scheduler heartbeat";
  if (!heartbeat.completedAt || heartbeat.startedAt > heartbeat.completedAt) {
    return Date.now() - heartbeat.startedAt.getTime() > 360_000 ? "Latest scheduler check was interrupted" : "Scheduler check in progress";
  }
  return Date.now() - heartbeat.completedAt.getTime() > 26 * 3_600_000 ? "Scheduler check overdue" : "Scheduler check completed";
}

export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ mint?: string; date?: string; through?: string; status?: string; template?: string; watch?: string; minimum?: string }> }) {
  const query = await searchParams;
  const mint = typeof query.mint === "string" ? query.mint.trim().slice(0, 44) : "";
  const start = utcDate(query.date);
  const end = utcDate(query.through);
  const until = end ? new Date(end.getTime() + 86_400_000) : undefined;
  const status = typeof query.status === "string" ? query.status : "";
  const focus = MONITORING_FOCUSES.find(focus => focus === query.template);
  const minimum = typeof query.minimum === "string" && /^\d+(?:\.\d+)?$/.test(query.minimum) ? Number(query.minimum) : undefined;
  const draft = { focus, mint: isSolanaAddress(query.watch) ? query.watch : undefined,
    minimumUsd: minimum !== undefined && minimum <= 1e12 ? minimum : undefined };
  const data = await readScoutDashboard({ mint: mint || undefined, from: start, until, status }).catch(() => null);
  const rows = (data?.snapshots ?? []).map(snapshot => snapshot.evidence as unknown as ScoutEvidenceRow);
  const leaderboard = mint ? rows : rows.filter(row => row.match).sort((a, b) => b.ranking - a.ranking);
  return <article className="app-stack">
    <header className="app-intro">
      <h1 className="page-title">Market Scout</h1>
      <p className="page-lede">Discover emerging Solana pools, inspect risk, and track the agent’s scheduled observations.</p>
      <Link href="/demo">Open the guided demo</Link>{" · "}<Link href="/replay">Replay a price policy</Link>
    </header>
    {data ? <section className="app-card">
      <h2>Public agent status</h2>
      <ScoutRefresh />
      <p>{data.agent?.paused ? "Paused" : data.agent ? "Scheduled" : "Awaiting first run"} · {data.agent?.intervalMinutes ? `Public observations due every ${data.agent.intervalMinutes} minutes` : "Background checks scheduled"}</p>
      <p>Last completed {data.agent?.lastRunAt?.toISOString() ?? "Pending"} · Next dispatch window {data.agent?.paused ? "Paused" : data.agent ? nextWindow(data.agent.nextRunAt, Boolean(data.agent.intervalMinutes)) : "First scheduled run"}</p>
      <p>{heartbeatStatus(data.heartbeat)}{data.heartbeat?.completedAt ? ` · ${data.heartbeat.completedAt.toISOString()} · ${data.heartbeat.runs} of ${data.heartbeat.due} due watchlists checked` : ""}</p>
      <p><a href="#scheduler-provenance">Check clock dispatches, completed jobs and backlog</a></p>
      <dl className="scout-metrics">
        <div><dt>Token observations</dt><dd>{data.tokenCounts.observations}</dd></div>
        <div><dt>Distinct tokens analyzed</dt><dd>{data.tokenCounts.analyzed}</dd></div>
        <div><dt>Distinct discovered tokens</dt><dd>{data.tokenCounts.discovered}</dd></div>
        <div><dt>Recent run success</dt><dd>{data.recentAttempts ? `${data.recentSuccesses} / ${data.recentAttempts}` : "Awaiting a result"}</dd></div>
        <div><dt>Completed research runs</dt><dd>{data.complete}</dd></div>
        <div><dt>Failed runs</dt><dd>{data.failed}</dd></div>
        <div><dt>Observations with alerts</dt><dd>{data.riskEvents}</dd></div>
        <div><dt>Active public watchlist rules</dt><dd>{data.agent && !data.agent.paused ? data.agent.watchlist.length : 0}</dd></div>
        <div><dt>Metered CoinGecko attempts today / month</dt><dd>{data.dayCalls} / {data.monthCalls}</dd></div>
        <div><dt>Finalized escrow verdicts</dt><dd>{data.approved + data.rejected}</dd></div>
        <div><dt>Approved payouts</dt><dd>{data.approved}</dd></div>
        <div><dt>Rejected and refunded</dt><dd>{data.rejected}</dd></div>
        <div><dt>Currently held verdicts</dt><dd>{data.held}</dd></div>
      </dl>
    </section> : <p role="status">Live activity storage is unavailable on this deployment.</p>}
    {data && <section className="app-card">
      <h2>CoinGecko request budget</h2>
      <p>{data.provider.demo ? "CoinGecko Demo REST profile" : "CoinGecko Pro REST profile"}
        {data.provider.premiumDisabled && " · premium data disabled"}
        {data.provider.conserve && " · a 120-minute minimum applies to recurring observations"}
        {data.provider.fallbackConfigured && " · Demo fallback configured"}</p>
      <p>{Math.max(0, data.limits.daily - data.dayCalls)} of {data.limits.daily} application requests remaining today · {Math.max(0, data.limits.monthly - data.monthCalls)} of {data.limits.monthly} this UTC month.</p>
      <p>These are Rubric application counters. They include requests reserved before sending.</p>
      <details><summary>Today’s requests by endpoint</summary>
        {data.endpoints.length ? <ul>{data.endpoints.map(endpoint => (
          <li key={endpoint.kind}>{endpoint.kind.replaceAll("_", " ")} · {endpoint.attempts}</li>
        ))}</ul> : <p>No metered requests yet today.</p>}
      </details>
    </section>}
    <section className="app-card">
      <h2>Filter evidence and runs</h2>
      <form className="scout-metrics">
        <label>Exact token mint <input className="app-input" name="mint" defaultValue={mint} /></label>
        <label>From UTC date <input className="app-input" type="date" name="date" defaultValue={start?.toISOString().slice(0, 10) ?? ""} /></label>
        <label>Through UTC date <input className="app-input" type="date" name="through" defaultValue={end?.toISOString().slice(0, 10) ?? ""} /></label>
        <label>Run status <select className="app-input" name="status" defaultValue={status}>
          <option value="">All</option><option value="succeeded">Succeeded</option><option value="running">Running</option><option value="retry">Retry pending</option><option value="failed">Failed</option>
        </select></label>
        <button className="btn" type="submit">Apply filters</button>
      </form>
    </section>
    <section className="app-stack" aria-labelledby="leaderboard"><h2 id="leaderboard">{mint ? "Token observation history" : "Emerging pool leaderboard"}</h2>
      <p>Market data by <a href="https://www.coingecko.com/en/api/">CoinGecko API</a>. {mint ? "Saved observations in the selected date range." : "Latest completed run in the selected date range, ranked by liquidity, volume and activity."}</p>
      <ScoutEvidence items={leaderboard} />
    </section>
    <section className="app-card" aria-labelledby="execution-history"><h2 id="execution-history">Execution history</h2>
      {data?.runs.length ? <ul>{data.runs.map(run => <li key={run.id}><time>{run.startedAt.toISOString()}</time> · {run.slot.startsWith("manual:") ? "Manual research" : "Scheduled slot"} · {run.status} · attempt {run.attempts}
        {run.finishedAt ? ` · ${((run.finishedAt.getTime() - run.startedAt.getTime()) / 1000).toFixed(1)}s` : ""}
        {scoutSourceFailures(run.report) > 0 && ` · ${scoutSourceFailures(run.report)} market sources unavailable`}
        {run.errorCode ? ` · ${run.errorCode}` : ""}{run.retryAt ? ` · eligible again ${run.retryAt.toISOString()}` : ""}</li>)}</ul> : <p>No matching runs.</p>}
    </section>
    <section className="app-card" id="scheduler-provenance"><h2>Scheduler dispatch history</h2>
      {data && <>
        <dl className="scout-metrics">
          <div><dt>GitHub clock · every 15 minutes</dt><dd>{data.github.state === "awaiting" ? "Awaiting first clock event" : data.github.state === "overdue" ? "Overdue" : "Recently observed"}</dd></div>
          <div><dt>Vercel schedule · every 30 minutes</dt><dd>{data.vercelSchedule.state === "awaiting" ? "Awaiting first clock event" : data.vercelSchedule.state === "overdue" ? "Overdue" : "Recently observed"}</dd></div>
          <div><dt>Vercel fallback · every 3 hours</dt><dd>{data.fallback.state === "awaiting" ? "Awaiting first fallback" : data.fallback.state === "overdue" ? "Overdue" : "Recently observed"}</dd></div>
          <div><dt>Independent secondary clock</dt><dd>{!data.secondary.configured ? "Unconfigured" : data.secondary.state === "awaiting" ? "Awaiting first clock event" : data.secondary.state === "overdue" ? "Overdue" : "Recently observed"}</dd></div>
          <div><dt>Due at last scheduler check</dt><dd>{data.heartbeat?.completedAt ? data.heartbeat.due : "Awaiting a result"}</dd></div>
        </dl>
        {data.github.missed !== null && data.github.missed > 0 && <p role="status">At least {data.github.missed} GitHub dispatch windows have passed beyond the delay allowance.</p>}
      </>}
      {data?.ticks.length ? <ul>{data.ticks.map(tick => {
        const workflowId = tick.workflowRunId ?? (/^github/.test(tick.source) ? tick.id : null);
        const source = tick.source === "vercel-schedule" ? "Vercel schedule"
          : tick.source === "vercel-fallback" ? "Vercel fallback"
          : tick.source === "github-schedule" ? "GitHub clock"
          : tick.source === "github-rerun" ? "GitHub rerun" : "Independent secondary clock";
        return <li key={tick.id}>
          <time dateTime={tick.startedAt.toISOString()}>{tick.startedAt.toISOString()}</time> · {source} · {tick.outcome.replaceAll("_", " ")} · {tick.processed} of {tick.due} due attempted
          {tick.completed !== null && <> · {tick.completed} completed · {tick.deferred} deferred</>}
          {tick.failed > 0 && <> · {tick.failed} failed or retrying</>}
          {tick.expectedAt && <> · {tick.source.startsWith("github") ? "Estimated window " : "Expected "}
            <time dateTime={tick.expectedAt.toISOString()}>{tick.expectedAt.toISOString()}</time>
            {" · "}{Math.round((tick.startedAt.getTime() - tick.expectedAt.getTime()) / 1000)}s to dispatch</>}
          {tick.queuedAt && <> · GitHub queued <time dateTime={tick.queuedAt.toISOString()}>{tick.queuedAt.toISOString()}</time></>}
          {tick.dispatchAttempts > 1 && <> · {tick.dispatchAttempts} dispatch attempts</>}
          {tick.finishedAt && <> · {((tick.finishedAt.getTime() - tick.startedAt.getTime()) / 1000).toFixed(1)}s to finish</>}
          {tick.publicRunId && <> · Public run <code>{tick.publicRunId}</code>{tick.publicOutcome && " · " + tick.publicOutcome}</>}
          {workflowId ? <> · <a href={"https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/" + workflowId}>Workflow run {workflowId}</a></> : <> · Dispatch <code>{tick.id}</code></>}
        </li>;
      })}</ul> : <p>Awaiting the first authenticated dispatch.</p>}
    </section>
    <MarketStreamStatus />
    <section className="app-card" id="verdicts"><h2>Public verdict log</h2>
      {data?.verdicts.length ? <ul>{data.verdicts.map(task => <li key={task.id}>
        <Link href={`/task/${task.id}`}>{task.title}</Link> · {task.state}
        {task.decidedAt && <> · <time dateTime={task.decidedAt.toISOString()}>{task.decidedAt.toISOString()}</time></>}
        {task.verdictReasoningHash && <> · <a href={`/api/tasks/${task.id}/evidence`}>Evidence</a></>}
        {task.txSettle && <> · <a href={explorerTxUrl(task.txSettle)}>Solana Explorer</a></>}
      </li>)}</ul> : <p>No matching verdicts.</p>}
    </section>
    <ScoutControls draft={draft} />
  </article>;
}
