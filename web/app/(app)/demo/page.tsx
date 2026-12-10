import Link from "next/link";
import { MarketAssistant } from "@/components/MarketAssistant";
import { evaluateMarketClauses } from "@/lib/market-policy";

export const metadata = { title: "Guided demo · Rubric" };
const mint = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";
const checks = evaluateMarketClauses([`COINGECKO_TOKEN:${mint} POLICY_V1 volume24hUsd >= 10000 USD`], []);
const proofs = {
  payout: "/task/cmxhqmwb1000008jynbf66egz",
  refund: "/task/cmxhquef1000008lc9mgq5mkq",
  agent: "/task/cmxhm6q27000008l7bs9kdnbx",
};
export default function JudgeDemo() {
  return <article className="app-stack">
    <header className="app-intro">
      <h1 className="page-title">The guided review</h1>
      <p className="page-lede">Follow a live Solana market observation from discovery through evidence, policy and escrow.</p>
      <p>Read-only scenarios open without a wallet. Historical transfers used Solana Devnet test USDC.</p>
    </header>
    <section className="app-card">
      <h2>Discover emerging Solana pools</h2>
      <p>Open the public agent’s latest saved discovery run, or ask for a live scan with a minimum liquidity threshold.</p>
      <Link href="/agents#leaderboard">Open discovery leaderboard</Link>
    </section>
    <section className="app-card">
      <h2>Inspect token risk</h2>
      <p>Expand a token to inspect liquidity, holder concentration, price movement and authority flags with coverage and source links.</p>
      <Link href={`/agents?mint=${mint}#leaderboard`}>Inspect WOJAK observations</Link>{" · "}
      <Link href="/research">Open live comparison</Link>
    </section>
    <MarketAssistant />
    <section className="app-card">
      <h2>Review a payout and a refund</h2>
      <p>Replay finalized Version 1 Devnet receipts. WOJAK passed a $1,000 volume floor and failed a $100 million floor. Both receipts show the exact comparison and its evidence hash.</p>
      <ul><li><Link href={proofs.payout}>Approved · 0.98 test USDC reached the worker</Link></li>
        <li><Link href={proofs.refund}>Rejected · 1.00 test USDC returned to the poster</Link></li></ul>
    </section>
    <section className="app-card">
      <h2>Try insufficient evidence</h2>
      <p>Controlled replay with a missing market observation. No escrow is created in this scenario.</p>
      <p><strong>{checks[0].result}</strong> · {checks[0].reason}</p>
    </section>
    <section className="app-card">
      <h2>Follow autonomous execution</h2>
      <p>Follow the current scout runs or open the previous background settlement with both independent agent reviews.</p>
      <Link href="/agents#execution-history">Public run history</Link>{" · "}
      <Link href={proofs.agent}>Background Devnet settlement</Link>
    </section>
  </article>;
}
