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
