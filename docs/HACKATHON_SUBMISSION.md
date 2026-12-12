# Rubric Protocol · Long Tail submission package

**Track** — AI Agents with CoinGecko Data. **Readiness** — the Devnet walkthrough is verifiable. The final public video URL and owner authorization are pending. The owner confirmed a solo entry.

**Deadline** — 15 December 2026 at 23:59:59 UTC, or 16 December at 05:29:59 IST. The listing names December 22 for results. [Official track and form](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data)

## Superteam form copy

| Field | Value |
| --- | --- |
| Live app or demo | [https://rubric-protocol-coingecko.vercel.app/demo](https://rubric-protocol-coingecko.vercel.app/demo) |
| Public GitHub | [https://github.com/AtharvDhiman/rubric-protocol-coingecko](https://github.com/AtharvDhiman/rubric-protocol-coingecko) |
| Demo video | Pending the viewer URL for `Rubric-Protocol-Cinematic-Master-Final-Clean-Sync.mp4`, **2:55**. The owner asked to hold publication. |
| Project and pitch | **Rubric Protocol** — A Solana research agent that scouts emerging pools, monitors signed rules, and uses traceable CoinGecko evidence to verify funded work. |
| CoinGecko API role | Market Scout uses CoinGecko Onchain REST to discover emerging pools and record liquidity, activity, holder coverage and price history. Scheduled runs persist source-linked observations. The verifier re-fetches evidence to check the exact threshold in a sealed market clause. Missing, stale or disputed inputs leave escrow on HOLD. |
| Solana integration | Wallets authorize watchlists and fund tasks. Rubric reads finalized Solana mint and freeze authorities for research. The Devnet program holds test USDC and executes authorized payout or refund. Public receipts tie the exact verdict digest to a finalized task and transaction. |
| Team X handles | One entrant. Enter the owner's confirmed @handle. |
| Feedback for CoinGecko | The onchain pool, token, trade, holder and OHLCV endpoints support discovery and evidence-backed monitoring in one integration. Explicit per-endpoint freshness, coverage and plan-limit metadata would help agents distinguish missing measurements from a temporary delay or entitlement limit. |

The official track accepts a public app or demo, a public repository and an accessible YouTube, Loom or X video up to three minutes. The README provides setup, a key-free environment template, four screenshots, and CoinGecko, Solana and existing-project disclosures. Research, Scout and demo display data attribution or source links near the market data. Review the entry for single-track and regional eligibility. [Judging and eligibility](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data) · [Attribution guide](https://brand.coingecko.com/resources/attribution-guide) · [README](../README.md) · [Environment template](../web/.env.example)

## What shipped for Long Tail

The October baseline already provided generic Solana Devnet escrow, sealed rubrics, signed work submission and verifier-controlled payout or refund. The separate December feature begins with the CoinGecko evidence adapter on **9 December 2026 at 15:56 IST**. It adds Market Scout, signed watchlists, durable scheduled research, sourced token risk and historical coverage, and exact market checks tied to public verdict receipts. December also added signed human HOLD and hardened the deployment. [October source](https://github.com/AtharvDhiman/rubric-protocol-coingecko/tree/dbe6d188a6ff347551bbe4af91fac94401696069) · [First feature commit](https://github.com/AtharvDhiman/rubric-protocol-coingecko/commit/67094f460ee7efa16c8e92d3730ff3fdd08fd598) · [December diff from the baseline](https://github.com/AtharvDhiman/rubric-protocol-coingecko/compare/dbe6d188a6ff347551bbe4af91fac94401696069...main)

## Judge evidence

| Area | Verified evidence |
| --- | --- |
| Autonomous Scout | The latest due job in the December 12 sample completed at 08:58 IST with public run `cmxjuugzk000008jsl20vjm9i`. An earlier Vercel run shown in the film completed one job and persisted 17 snapshots. Recent GitHub schedule events authenticated and had zero jobs due. Delays were observed. [Scheduler](https://rubric-protocol-coingecko.vercel.app/agents#scheduler-provenance) · [GitHub fallback log](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48931357612) |
| CoinGecko | WOJAK and SOL each returned three attributed pools from fresh Pro REST reads at 10:31 IST. A separate Demo key is unavailable and production fallback remains unverified. [Research](https://rubric-protocol-coingecko.vercel.app/research) |
| Solana payout and refund | Independent finalized Devnet RPC checks matched the public digests and token balance deltas. The worker received **0.98** and the fee account **0.02** test USDC at slot **531906836**. The refund returned **1.00** test USDC at slot **531906898**. [Payout](https://rubric-protocol-coingecko.vercel.app/task/cmxiz8vjq000008jw12to7xkf) · [Refund](https://rubric-protocol-coingecko.vercel.app/task/cmxiz97xd000007l5wn45ffu5) |
| Signed human HOLD | Independent Ed25519 validation matched the signed task and canonical reason hash. The on-chain task remains submitted, and **1.00 test USDC** remains in its canonical escrow token account. [Public HOLD](https://rubric-protocol-coingecko.vercel.app/task/cmxizb118000107l5ieg548ge) |
| Tests and release | Main `2c1116e` passed 1,075 web tests with seven opt-in skips, Prisma validation, ESLint, TypeScript, the Linux build and the protected security gate. The exact SBPF v3 program passed 50 isolated Anchor cases with two short-grace-only skips. The separate protected migration run found zero pending migrations. [Web](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839891243) · [Security](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839891218) · [Database](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839921570) · [Anchor evidence](DEVNET_LIVENESS_RELEASE.md) |
| Desktop and mobile | The home, demo, research, Scout and three receipt pages returned HTTP 200 at 1440 and 390 px. Demo navigation and receipt links rendered. CSP blocked three unnonced styles on each terminal receipt page. Evidence and balances independently verified. [Live checks](PRODUCTION_CUTOVER_EVIDENCE.md) |

The aggregate sample of 19 signed Scout actions across six wallet addresses includes operator and test traffic. Independent adoption, retention and tester feedback remain unverified. [Usage evidence](PRODUCTION_CUTOVER_EVIDENCE.md#usage-evidence)

## Release checklist

- [x] Public repo, guided demo, Research, Market Scout and payout, refund and HOLD links checked. Start with the [wallet-free walkthrough](JUDGE_WALKTHROUGH.md).
- [x] Setup, attribution and the December scope boundary, screenshots and safe example configuration documented.
- [x] Production database isolation, rollback procedure and Devnet trust limits documented. Current runtime permissions are scoped. Old deployment credentials remain a separate risk until owner-approved revocation is verified. [Security PR](https://github.com/AtharvDhiman/rubric-protocol-coingecko/pull/7) · [Trust model](TRUST_MODEL.md)
- [x] The approved 2:55 master and matching captions exist locally. [Chapters](DEMO_VIDEO_SCRIPT.md)
- [ ] Provide the viewer URL for the approved cut or authorize its Unlisted upload. Test signed-out playback and duration. Add the actual URL here and to the README and chapter guide.
- [ ] Confirm the solo entrant's X handle and review the exact form values.
- [ ] Owner reviews both docs PRs and their current GitHub checks, then approves merging. [Security PR](https://github.com/AtharvDhiman/rubric-protocol-coingecko/pull/7) · [Submission PR](https://github.com/AtharvDhiman/rubric-protocol-coingecko/pull/11)
- [ ] Owner reviews the new receipt styling regression and remaining Devnet risks, then explicitly approves sending the completed Superteam entry.

The Devnet verifier, upgrade authority, wallet authorization, scheduler and upstream services remain trusted. Telegram hosting, the continuous WebSocket worker, marketplace and Mainnet are deferred. [Open requirements](FINAL_COMPETITIVE_UPGRADE_TRACKER.md)
