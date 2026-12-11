import Link from "next/link";
import { MarketAssistant } from "@/components/MarketAssistant";
import { ScoutEvidence, type ScoutEvidenceRow } from "@/components/ScoutEvidence";
import { prisma } from "@/lib/db";
import { DEMO_MODE } from "@/lib/demo";
import { explorerTxUrl } from "@/lib/env";
import { evaluateMarketClauses } from "@/lib/market-policy";
import { MONITORING_FOCUSES } from "@/lib/market-scout";
import { PUBLIC_SCOUT } from "@/lib/server/market-orchestrator";
import { monitoringLink, scoutTemplates } from "@/lib/scout-templates";
import styles from "./demo.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Guided demo · Rubric" };

const mint = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";
const missing = evaluateMarketClauses([`COINGECKO_TOKEN:${mint} POLICY_V1 volume24hUsd >= 10000 USD`], [])[0];
const receipts = [
  { outcome: "Approved", movement: "0.98 test USDC paid to the worker", observed: "11,380.8846844501", floor: "1,000",
    id: "cmxhqmwb1000008jynbf66egz", signature: "cpXJc9y5ETaw1q6Gm7eMTLnNqhpjuqDF2ARHeKfK1kyMNuMXHACsm1Qkay9T4Xa2KFt1ti5kqNx2xUKCeRqy4h6" },
  { outcome: "Rejected", movement: "1.00 test USDC refunded to the poster", observed: "11,386.2927512228", floor: "100,000,000",
    id: "cmxhquef1000008lc9mgq5mkq", signature: "iryjQp8RrHDqsjdUkUgk2YxkMNDqfkVa4gcEVa3fHpbjEqt8jket5K17fPPCd3yqu3eLkenKaPMgp1741EWCq1d" },
] as const;

async function scoutEvidence() {
  if (DEMO_MODE) return null;
  const [run, ticks] = await Promise.all([
    prisma.marketRun.findFirst({ where: { agentId: PUBLIC_SCOUT, status: "succeeded" }, orderBy: { startedAt: "desc" },
      select: { finishedAt: true, snapshots: { take: 24, select: { evidence: true } } } }),
    prisma.scoutTick.findMany({ where: { source: "github-schedule", finishedAt: { not: null } },
      orderBy: { startedAt: "desc" }, take: 4 }),
  ]);
  return { run, ticks };
}

export default async function JudgeDemo() {
  const activity = await scoutEvidence().catch(() => null);
  const observations = (activity?.run?.snapshots ?? []).map(row => row.evidence as unknown as ScoutEvidenceRow)
    .filter(row => row.match).sort((a, b) => b.ranking - a.ranking).slice(0, 3);

  return <article className={styles.walkthrough}>
    <header className={styles.hero}>
      <div>
        <p className={styles.eyebrow}>Long Tail · Solana</p>
        <h1>Turn market signals into verifiable work.</h1>
        <p>Rubric finds emerging pools, monitors them against your rules, and verifies sealed work before Solana releases a bounty.</p>
        <a href="#discover" className={styles.start}>Explore the live walkthrough</a>
      </div>
      <dl className={styles.heroProof}>
        <div><dt>Market sources</dt><dd>CoinGecko + Solana</dd></div>
        <div><dt>Read-only demo</dt><dd>Wallet optional</dd></div>
        <div><dt>Escrow evidence</dt><dd>Solana Devnet</dd></div>
      </dl>
    </header>

    <nav aria-label="Guided demo sections" className={styles.steps}>
      <a href="#discover">Discover</a><a href="#monitor">Monitor</a><a href="#decide">Decide</a><a href="#settle">Settle</a>
    </nav>

    <section id="discover" className="app-card app-stack">
      <header className={styles.sectionHead}>
        <div><h2>Discover emerging Solana pools</h2><p>Expand a pool to see reserve, turnover and which inputs contributed to its risk score.</p></div>
        <Link href="/agents#leaderboard">Full leaderboard</Link>
      </header>
      {activity?.run?.finishedAt
        ? <p>Latest saved public run · <time dateTime={activity.run.finishedAt.toISOString()}>{activity.run.finishedAt.toISOString()}</time></p>
        : <p role="status">Saved Scout observations are currently unavailable here. Try a live research question below.</p>}
      <ScoutEvidence items={observations} />
      <p>Risk estimates describe the available inputs. Market data by <a href="https://www.coingecko.com/en/api/">CoinGecko API</a>.</p>
    </section>

    <section id="monitor" className={styles.group}>
      <MarketAssistant />
      <div className="app-card app-stack">
        <h2>Monitor a rule</h2>
        <p>Try “Monitor WOJAK liquidity”, review the unsigned settings, then enable the inbox with a wallet signature. Research signatures authorize monitoring only.</p>
        <div className={styles.templates}>{MONITORING_FOCUSES.map(focus =>
          <Link key={focus} href={monitoringLink(focus, focus === "emerging" ? {} : { mint })}>{scoutTemplates[focus].label}</Link>)}</div>
        <h3>Recorded clock dispatches</h3>
        {activity?.ticks.length ? <ul className={styles.dispatches}>{activity.ticks.map(tick => <li key={tick.id}>
          <time dateTime={tick.startedAt.toISOString()}>{tick.startedAt.toISOString()}</time>
          <a href={`https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/${tick.id}`}>GitHub clock run {tick.id}</a>
          <span>{tick.outcome.replaceAll("_", " ")} · {tick.processed} of {tick.due} due{tick.publicOutcome ? ` · Public Scout ${tick.publicOutcome}` : ""}</span>
        </li>)}</ul> : <p role="status">Awaiting the first recorded GitHub clock run.</p>}
        <Link href="/agents#scheduler-provenance">Open the scheduler log</Link>
      </div>
    </section>

    <section id="decide" className="app-card app-stack">
      <h2>Compare the exact sealed threshold</h2>
      <p>A poster seals a numeric volume rule and funds a Devnet bounty. Rubric checks the submitted work, source identity, evidence freshness and exact decimal comparison before signing.</p>
      <div className={styles.hold}>
        <h3>Missing-evidence replay <span>HOLD</span></h3>
        <p>{missing.reason} This controlled replay leaves the escrow untouched.</p>
      </div>
      <Link href={`/create?marketMint=${mint}&minVolume=1000`}>Inspect the unsigned example policy</Link>
    </section>

    <section id="settle" className="app-card app-stack">
      <h2>Verify the Devnet settlement</h2>
      <p>Two finalized historical receipts use different sealed volume floors. Each evidence file contains the original source, exact comparison and reasoning hash.</p>
      <div className={styles.receipts}>{receipts.map(receipt => <article key={receipt.id} className={styles.receipt}>
        <h3>{receipt.outcome}</h3>
        <strong>{receipt.movement}</strong>
        <dl>
          <div><dt>Observed 24h volume</dt><dd>${receipt.observed} USD</dd></div>
          <div><dt>Sealed minimum</dt><dd>${receipt.floor} USD</dd></div>
        </dl>
        <div className={styles.templates}>
          <Link href={`/task/${receipt.id}`}>Task receipt</Link>
          <a href={`/api/tasks/${receipt.id}/evidence`}>Verify evidence</a>
          <a href={explorerTxUrl(receipt.signature)}>Solana Explorer</a>
        </div>
      </article>)}</div>
    </section>

    <details className="app-card">
      <summary>Architecture and trust model</summary>
      <p>GitHub supplies a signed clock trigger. Postgres stores due jobs, notifications and verdict evidence. CoinGecko supplies market observations. Two review passes and deterministic policy checks gate the configured verifier, which signs the Devnet transaction. Solana anchors the verdict hash. The verifier and program upgrade authority remain trusted.</p>
    </details>
  </article>;
}
