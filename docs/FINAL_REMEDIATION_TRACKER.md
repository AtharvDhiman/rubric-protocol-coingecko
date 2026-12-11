# Final remediation tracker

Baseline `afa997d` · independent score 7.3/10 · the source and receipts are pinned in [the previous audit](SUBMISSION_READINESS_AUDIT.md).

| Audit gap | Implementation and acceptance | Verification |
| --- | --- | --- |
| Daily scheduling, backlog and unknown trigger origin | Use GitHub Actions for a 15-minute dispatch with Vercel fallback. Authenticate the repository, workflow, audience and schedule claim. Keep a bounded Postgres queue with oldest-first private dispatch, a due public slot, retries and final failure states. Record trigger IDs and outcomes. | JWT, concurrency and restart tests plus at least two GitHub runs confirmed as schedule events. |
| Manual monitoring setup and unclear alert value | Link validated research to a wallet-reviewed watchlist draft. Provide templates for the six requested monitoring objectives. | Validate preset data, watchlist link through the browser, signed save and alert checks where available. |
| Data completeness and reproducibility | Keep exact pool identity checks. Show completeness and source limits. Verify provider entitlements using the existing server configuration. | Live app and provider checks, replay and freshness tests, and a bounded socket handshake where supported. |
| Financial liveness and trusted authority | Preserve sealed policies and verified Devnet receipts. Review recipient accounts, reconciliation, authority separation and signed human review. | Anchor, route and Devnet evidence. Live review needs an authorized wallet. A deployed program change requires explicit approval. |
| Dependency findings and access | Map advisory IDs, package paths, patched versions and safe alternatives. Protect credentials and bounded public routes. | Clean installs, audit and authentication regression tests. |
| Fragmented judge walkthrough | Provide one guided page with sourced research, recorded runs, exact policy checks, payout, refund and a labelled HOLD replay. | Desktop and mobile browser checks, preview and production. |
| Missing current demo video | Record verified live application behavior and deliver a narrated, captioned short video privately. | Validate playback and duration. Public upload and submission require owner approval. |
| Limited load data and unbounded retained history | Measure a controlled workload and define retention without deleting escrow receipts. | Report observed latency, throughput, errors and test scope. |
| Final submission and evidence | Update submission docs and eligible commits. Re-score against the five official criteria using only observed results. | Match CI and live deployment and disclose blockers. |

## Scheduling decision

GitHub Actions uses the existing public repository and a short-lived signed identity, so it requires no new account, payment or shared scheduler token. GitHub can delay or drop a scheduled run when capacity is constrained. Postgres identifies due and interrupted work across dispatches. The Vercel Hobby cron remains an independent daily fallback. Cloudflare Workers can dispatch a secured HTTP request on its free tier, but hosting a new Worker requires a configured account and separate authentication. Generic hosted cron services have similar new-account and shared-secret requirements. The public discovery interval starts at 120 minutes to leave headroom under the existing 6,000 monthly application reservations. [GitHub schedule limits](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [Vercel cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Cloudflare Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

## Current disposition

| Requirement | Disposition |
| --- | --- |
| Templates, guided workflow, live browser checks and evidence export | Verified on Vercel. An independently signed private watchlist verified persisted configuration, nonce replay rejection and authentic holder data. |
| CoinGecko usage, pool coverage, freshness, replay and provider access | Verified on Vercel. The existing key successfully authenticated a WebSocket handshake. Long-lived channel delivery remains outside verified scope. |
| Escrow liveness and visible proof | Three archived settlements were verified independently. Two additional production tasks exercised the complete Devnet creation, funding, submission and adjudication flow. The contract liveness repairs passed the local Anchor suite and await approval for a coordinated program and client release. |
| Security and retention | Terser patched. Six high and sixteen moderate npm findings remain documented with ownership, compatibility and reachability. PostgreSQL fixtures verified bounded retention and indexed queue lookup. |
| Clock execution | GitHub Actions is configured and enabled. Multiple production rows independently attributable to verified clocks remain an acceptance requirement. Operator runs and any daily fallback are reported separately. |
| Private video and submission | A 2:51 cut was generated from actual browser recordings. The organizer requires a publicly viewable URL and the owner controls publication and submission. |

[Final audit and evidence](FINAL_HACKATHON_AUDIT.md)
