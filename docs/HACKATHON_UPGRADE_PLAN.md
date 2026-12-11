# Long Tail upgrade plan

## Baseline

Audit base `823859b`. The target repository is AtharvDhiman/rubric-protocol-coingecko. The original Rubric repository is outside this release. The existing deployment serves real Devnet payout and refund receipts, a 50 test-USDC cap, an allowlisted human review route, CoinGecko token research and a daily verifier health and retry job. The existing market gate agrees two model outputs, which cannot guarantee threshold arithmetic. Research watchlists are browser-local. No durable discovery queue, public run ledger or guided judge route exists at this base.

Superteam lists the build window as 1–15 December 2026. An existing project needs a separate feature built from 1 December. The track asks for a public repository, live app or demo, publicly viewable video of at most three minutes, setup and integration details, and two to four screenshots or GIFs. CoinGecko attribution and real Solana use are required. [Track rules](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data) · [Event](https://superteam.fun/earn/hackathon/long-tail)

Vercel Hobby is confirmed for this project. Use daily cron with durable Postgres state and bounded work per invocation. CoinGecko Pro authentication already works for token research. The credit balance and expiration of the deployed key require an authenticated account response. The sponsor's published Analyst allocation is an entitlement offer, not an account balance.

## Order of implementation

1. Enforce a versioned deterministic market policy against exact decimal source values. Keep old receipts readable. Validate sealed clauses and chain state before signing.
2. Persist discovery and monitoring configuration, scheduled runs, snapshots, retries, API usage and activity. Add Solana pool discovery and explainable independent risk factors.
3. Add a wallet-free demo, evidence inspector and constrained natural language tool routing. Sign and scope persistent mutations.
4. Test acceptance and recovery, deploy a preview, migrate additively and verify live Devnet. Implement P1 work after P0 checks.

## Follow-up sequence from the verified release

1. Protect recovery of signed settlements. Exercise finalized, unconfirmed, expired and different-transaction cases before promoting the change.
2. Correct the dashboard's date and status filters and persist a scheduler heartbeat across invocations.
3. Add authenticated in-app alert history and acknowledgement. Replay the archived deterministic checks with their original timestamps, then report application-level credit usage and durable provider cooldown.
4. Verify the additive database changes, preview, production routes and Devnet settlement. Keep deployment-only gaps explicit in the status tracker.

## Acceptance and operational limits

The dated release checks, finalized journaled payout, legacy receipt compatibility, signed inbox and scheduler heartbeat are recorded in the [test report](TEST_REPORT.md). The [tracker](IMPLEMENTATION_STATUS.md) keeps key-specific socket entitlement, persistent infrastructure, reviewer authorization, outbound delivery and publication open. The application continues to poll within its current daily schedule and internal CoinGecko budgets.
