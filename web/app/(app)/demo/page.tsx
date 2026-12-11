import Link from "next/link";
import Image from "next/image";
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

const stages = [
  { id: "discover", label: "Discover", detail: "CoinGecko finds emerging Solana pools.", icon: "search" },
  { id: "monitor", label: "Monitor", detail: "A signed rule tracks the exact mint.", icon: "signal" },
  { id: "decide", label: "Decide", detail: "Fresh evidence is checked against a sealed rule.", icon: "check" },
  { id: "settle", label: "Settle", detail: "Solana anchors the verdict and records the movement.", icon: "seal" },
] as const;

const icons = {
  search: "M15.5 15.5 21 21M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  signal: "M3 13h4l3-7 4 12 3-5h4",
  check: "M5 12l4 4L19 6M11 21a9 9 0 1 1 10-10",
  seal: "M12 3 20 7v10l-8 4-8-4V7l8-4ZM9 12l2 2 4-4",
};

async function scoutEvidence() {
  if (DEMO_MODE) return null;
  const [run, ticks] = await Promise.all([
    prisma.marketRun.findFirst({ where: { agentId: PUBLIC_SCOUT, status: "succeeded" }, orderBy: { startedAt: "desc" },
      select: { finishedAt: true, snapshots: { take: 24, select: { evidence: true } } } }),
    prisma.scoutTick.findMany({ where: { source: { in: ["github-schedule", "vercel-schedule", "vercel-fallback", "secondary-clock"] }, finishedAt: { not: null } },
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

    <nav aria-label="Guided demo sections" className={styles.pipeline}>
      <ol>
        {stages.map(stage => <li key={stage.id}>
          <a href={`#${stage.id}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d={icons[stage.icon]} />
            </svg>
            <span><strong>{stage.label}</strong><small>{stage.detail}</small></span>
          </a>
        </li>)}
      </ol>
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
          {tick.source === "vercel-fallback" || tick.source === "vercel-schedule"
            ? <span>{tick.source === "vercel-schedule" ? "Vercel schedule" : "Vercel fallback"} · <code>{tick.id}</code></span>
            : tick.source === "secondary-clock" ? <span>Independent clock · <code>{tick.id}</code></span>
              : <a href={"https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/" + (tick.workflowRunId ?? tick.id)}>GitHub clock run {tick.workflowRunId ?? tick.id}</a>}
          <span>{tick.outcome.replaceAll("_", " ")} · {tick.processed} of {tick.due} due attempted
            {tick.completed !== null && (" · " + tick.completed + " completed")}{tick.publicOutcome ? ` · Public Scout ${tick.publicOutcome}` : ""}</span>
        </li>)}</ul> : <p role="status">Awaiting the first recorded clock dispatch.</p>}
        <Link href="/agents#scheduler-provenance">Open the scheduler log</Link>
      </div>
    </section>

    <section id="decide" className="app-card app-stack">
      <h2>Compare the exact sealed threshold</h2>
      <p>A poster seals a numeric volume rule and funds a Devnet bounty. Rubric checks the submitted work, source identity, evidence freshness and exact decimal comparison before signing.</p>
      <figure className={styles.decision}>
        <figcaption>Settlement decision flow</figcaption>
        <div className={styles.gate}>Sealed policy + submitted work + CoinGecko evidence</div>
        <ul>
          <li><strong>Approve</strong><span>Evidence meets the rules and both reviews agree.</span><span>Pay worker minus fee.</span></li>
          <li><strong>HOLD</strong><span>Evidence is missing, stale or disputed.</span><span>Leave escrow in place.</span></li>
          <li><strong>Reject</strong><span>A deterministic rule fails or both reviews reject.</span><span>Refund the poster.</span></li>
        </ul>
      </figure>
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
      <p><a href="https://github.com/AtharvDhiman/rubric-protocol-coingecko/blob/main/docs/TRUST_MODEL.md">Inspect verifier authority and signer responsibilities</a>.</p>
      <dl className={styles.architecture}>
        <div><dt>CoinGecko</dt><dd>Pool discovery, activity, holders and historic prices.</dd></div>
        <div><dt>GitHub Actions → Postgres</dt><dd>Authenticated dispatch, queued runs and wallet inboxes.</dd></div>
        <div><dt>Policy checks → Verifier → Solana</dt><dd>The configured verifier signs. Devnet stores the settlement and verdict hash.</dd></div>
      </dl>
      <p>The verifier and program upgrade authority remain trusted.</p>
    </details>
    <section className="app-card app-stack" aria-labelledby="demo-captures">
      <h2 id="demo-captures">What the evidence looks like</h2>
      <div className={styles.captures}>
        <figure>
          <a href="/demo-evidence/research.jpg" aria-label="Open full-size token research capture">
            <Image src="/demo-evidence/research.jpg" alt="WOJAK token report showing reported reserves, a daily closing-price chart and holder concentration." width={1180} height={766} sizes="(max-width: 800px) 90vw, 50vw" />
          </a>
          <figcaption>Saved research capture from CoinGecko data. <Link href="/research">Open live token research</Link></figcaption>
        </figure>
        <figure>
          <a href="/demo-evidence/receipt.jpg" aria-label="Open full-size Devnet receipt capture">
            <Image src="/demo-evidence/receipt.jpg" alt="Historical Devnet receipt showing both reviews, the observed value, and the evidence hash." width={590} height={680} sizes="(max-width: 800px) 90vw, 34vw" />
          </a>
          <figcaption>Historical receipt with its original comparison. <Link href={`/task/${receipts[0].id}`}>Open the verified payout</Link></figcaption>
        </figure>
      </div>
    </section>
  </article>;
}
