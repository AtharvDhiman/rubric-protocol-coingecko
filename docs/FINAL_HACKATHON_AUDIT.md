# Rubric Protocol final hackathon audit

11 December 2026 · Long Tail AI Agents with CoinGecko Data

This records the earlier 8.5/10 assessment. The [competitive re-audit](ULTIMATE_HACKATHON_AUDIT.md) supersedes it for current application status and scoring.

**Verified application release** `a038efd` on Vercel. The separate Solana liveness patch `2bb17fb` passed local validator testing. The shared Devnet program has not been upgraded. This engineering assessment applies the five organizer criteria with equal weights and uses the previous independent score as the baseline. [Live demo](https://rubric-protocol-coingecko.vercel.app/demo) · [Production deployment](https://vercel.com/ayushdhiman9997-8957s-projects/rubric-protocol-coingecko/DNUHPSQ2Ljkd6ePZbocGA28esMEs) · [Linux CI](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48731585172) · [Official judging and submission rules](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data)

## Judging assessment

| Official criterion | Previous | Current | Evidence and limits |
| --- | ---: | ---: | --- |
| Usefulness | 7.0 | 8.3 | Natural-language discovery and monitoring feed six reusable templates. The browser verified the unsigned route with the exact mint. An independently signed private rule was persisted, executed, produced a real market alert and was paused. Regular customer usage and alert delivery at sustained scale remain unproven. |
| CoinGecko data at work | 8.5 | 9.0 | Live reserve concentration, cached historical and holder evidence, pool identity and timestamps drive both monitoring and policy decisions. The sampled WOJAK result measured three verified pools, about $194,337 in combined reported reserves and 93.03% in the largest. Authenticated socket entitlement returned 101. Streaming, manipulation detection and beneficial-owner resolution remain outside verified capability. |
| Execution and autonomy | 6.5 | 7.4 | Authenticated dispatch, due-job leases and retries are deployed, and a private run completed in 870 ms with no provider failure on one mint. Multiple independent clock-triggered job runs and longer-term uptime require separate evidence. |
| Solana integration | 8.5 | 8.8 | Rechecked three archived receipts and executed two fresh production Devnet lifecycles with independently verified finality, asset deltas and matching evidence hashes. Local Anchor cases cover both account liveness hazards. The verifier and program upgrade authority remain trusted. Live human reviewer authorization remains unavailable. |
| Design and demo | 6.0 | 8.8 | One wallet-free flow exposes live research, saved evidence, the unsigned draft, HOLD and finalized payouts. The guided pipeline uses subtle motion, the decision diagram shows all three outcomes, and real captures illustrate source and receipt evidence. Desktop and mobile browser scenarios passed. The official video URL requires owner approval. |

**Final re-audit score 8.5/10.** The target is 9.5. Reliability evidence, decentralized authority controls and submission publication constrain the score.

## Verification

| Check | Observed result |
| --- | --- |
| Production monorepo web | 1,007 passing across 52 test files. Seven opt-in live judge tests skipped. Zero failures. ESLint with zero warnings, TypeScript, Prisma validation and Next production build passed. The patched Linux clean install and build succeeded through GitHub Actions. |
| Solana branch locally | Default SBF build, 49 passed with two short-grace cases pending. Short-grace SBF, all 51 cases passed, including approval refusal without worker ATA, successful rejection without it, and existing canonical escrow surplus/refund. The first Windows-generated wrapper ended on a stray CR after all 51 cases passed. The default validator rerun used LF and exited zero. |
| Desktop and mobile Chrome | Home, Research, Agents, Docket, Stats and Demo loaded. Verified research form, pool coverage, SHA-256 evidence download, local watchlist add/remove, sources, unsigned exact-mint rule and Devnet links. Verified four visual navigation cards, three settlement paths, both evidence images and reduced motion. No mobile horizontal overflow was observed. Axe passed 30 automated rules in each tested view and found zero automatic WCAG A/AA violations. It left color contrast for manual review. |
| Postgres 18 | Applied all migrations to an isolated server. Six retention SQL statements preserved public runs, active work, unread and settlement alerts while removing eligible old private history and expired meter/nonce rows. The fixture passed. |
| Dependencies | Lockfile audit moved from 23 findings (6 high, 17 moderate) to 22 (6 high, 16 moderate), with zero critical. Terser is patched. The other findings and compatibility constraints have a per-package record. [Security report](SECURITY_REPORT.md) |
| Signed watchlist | An authorized throwaway wallet saved a holder template and a replayed authorization was rejected. WOJAK returned 30.172%, below the alert threshold. A separate CASH run `cmximhvd2000008l6efsq8hwx` measured 78.734%, created a real inbox alert and accepted the owning wallet's acknowledgment. It rejected a second acknowledgment. The test rules were paused afterward. [Test history](TEST_REPORT.md) |
| Public Scout operator run | Run `cmximrlwg000007i9oa1u91nk` returned 17 real observations and zero source failures. This was a signed operator-triggered refresh and provides no clock-execution evidence. [Market Scout](https://rubric-protocol-coingecko.vercel.app/agents) |

## Measured production workload

From one client, two concurrent readers completed 116 warm public page requests over 60.2 seconds with zero HTTP errors. The workload issued no research or settlement requests.

| Route | Requests | p50 | p95 |
| --- | ---: | ---: | ---: |
| /demo | 29 | 273 ms | 484 ms |
| /agents | 30 | 461 ms | 562 ms |
| /research | 29 | 38 ms | 72 ms |
| /docket | 28 | 268 ms | 556 ms |

A separate sequence of 12 requests for the same live research mint returned two distinct provider timestamps and ten reused observations (83.3% in that sample). The application meter rose from 23 to 29 daily reservations and from 74 to 80 monthly reservations across that sequence. The meter aggregates all caller traffic. The sample does not indicate the cache ratio or usage of other workloads. One unthrottled Chrome desktop run recorded 664 ms first contentful paint, and one mobile viewport run recorded 584 ms. These figures are smoke measurements rather than a capacity or performance guarantee.

In isolated PostgreSQL 18 with 10,000 synthetic watchlists and 1,100 due synthetic watchlists, `EXPLAIN ANALYZE` observed 0.093 ms to select six due rows and 0.241 ms to count due rows, using the existing due index. This in-memory fixture excludes network and production database latency. Production peak job throughput and long-run error and retry rates remain unmeasured.

## Genuine Devnet receipts

The audit read finalized signatures using Solana RPC and independently checked program invocation and token balance changes. Public evidence hashes matched their stored and on-chain digests. The two older receipts preserve their original exact comparisons. The newer payout also records freshness and the finalized settlement journal.

| Outcome | Slot | Token balance change | Evidence |
| --- | ---: | --- | --- |
| Policy judged above the $1,000 floor, payout | 531595704 | +0.98 test USDC to worker and +0.02 fee | [Verdict digest and exact comparison](https://rubric-protocol-coingecko.vercel.app/api/tasks/cmxhqmwb1000008jynbf66egz/evidence) · [Explorer](https://explorer.solana.com/tx/cpXJc9y5ETaw1q6Gm7eMTLnNqhpjuqDF2ARHeKfK1kyMNuMXHACsm1Qkay9T4Xa2KFt1ti5kqNx2xUKCeRqy4h6?cluster=devnet) |
| Policy judged below the $100 million floor, refund | 531595854 | +1.00 test USDC to poster | [Verdict digest and exact comparison](https://rubric-protocol-coingecko.vercel.app/api/tasks/cmxhquef1000008lc9mgq5mkq/evidence) · [Explorer](https://explorer.solana.com/tx/iryjQp8RrHDqsjdUkUgk2YxkMNDqfkVa4gcEVa3fHpbjEqt8jket5K17fPPCd3yqu3eLkenKaPMgp1741EWCq1d?cluster=devnet) |
| Journaled payout and replay | 531601975 | +0.98 test USDC to worker and +0.02 fee | [Journal and fresh evidence](https://rubric-protocol-coingecko.vercel.app/api/tasks/cmxhrqa2s000007l6e207wzm3/evidence) · [Explorer](https://explorer.solana.com/tx/4WqAdPqe6RSk4Xu1RzDs5HpLbUbi8nJTbuiLE37W6nxT6xRpJvd4vXcufN3NV2AJ1NAb1FYMd1QZZfTVGgoaYWXy?cluster=devnet) |
| Fresh lifecycle payout, $10,922.1432694816 against $1,000 | 531801962 | +0.98 test USDC to worker and +0.02 fee | [Verdict evidence](https://rubric-protocol-coingecko.vercel.app/api/tasks/cmxik941w000108lijwzfho0e/evidence) · [Explorer](https://explorer.solana.com/tx/5PVF3rDTwHg63pmsA6vE8smjMnt3sMFoFbzT1s2JcvKuA6nRYscjNrCPTypnMtaortHKMF4HmPTyokcn8HhyHrn?cluster=devnet) |
| Fresh lifecycle refund, $10,922.1432694816 against $100 million | 531802186 | +1.00 test USDC to poster | [Verdict evidence](https://rubric-protocol-coingecko.vercel.app/api/tasks/cmxikaa8i000208livc6f16kd/evidence) · [Explorer](https://explorer.solana.com/tx/FbvM172jpiwCWEUZZCDYyxSwX92x5V2uueTFBVqiS3hHwth6nanUPk9rwhw9JoYKeSa7y8mkKXKwD7Cn1iXNmoi?cluster=devnet) |

Creation and work submission for the fresh payout finalized at slots 531801929 and 531801940. The corresponding refund stages finalized at slots 531802160 and 531802168. The first proof attempt received a Devnet RPC 503 before creating a task. The retry used the official Solana Devnet endpoint and completed both workflows.

The live limits endpoint reported an initialized, unpaused 50 test USDC cap. The verifier health endpoint reported readiness when sampled. Review eligibility reported that the live allowlist was disabled. [Devnet limits](https://rubric-protocol-coingecko.vercel.app/api/limits) · [Verifier health](https://rubric-protocol-coingecko.vercel.app/api/health/verifier)

The judge demo's missing-evidence HOLD is a controlled replay without asset movement. Before the deployed-program repair, the app's current mitigation remains randomized task IDs and atomic, idempotent recipient-account provisioning. The local contract now accepts an existing canonical escrow ATA without reopening a task, and rejection can omit the worker ATA. Changing the shared deployment requires approval and a coordinated IDL/client rollout. Approval still requires the canonical worker token account. The verifier needs Devnet SOL for fees and any required recipient-account creation. Finite verifier balance, freeze authority and application-level retirement of ambiguous pending signatures remain operational constraints.

## Clock execution evidence

The production schedule requests a dispatch at minutes 07, 22, 37 and 52 every UTC hour. The public Scout runs every 120 minutes. A tick can be authentic and process zero jobs. A successful workflow and a completed job are distinct evidence. The Vercel fallback retains its daily window. [GitHub clock workflow](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/workflows/market-scout.yml) · [Public execution evidence](https://rubric-protocol-coingecko.vercel.app/agents#scheduler-provenance)

At 07:05:01 UTC on 11 December (12:35:01 IST), the enabled workflow on the public default branch had returned no GitHub schedule events. The production scheduler history contained no authenticated clock dispatch. The Vercel project API confirmed that the production deployment registered the enabled daily Scout fallback at 07:00 UTC. The observation window ended five minutes into the Vercel Hobby hourly execution window. The operator refresh was excluded from clock evidence. The required repeated unattended execution remains unverified. [GitHub schedule delays](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [Vercel Hobby timing](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Public execution evidence](https://rubric-protocol-coingecko.vercel.app/agents#scheduler-provenance)

## Private demo video

The rendered English video is 171.02 seconds, 1600×900, 30 fps, H.264 with 48 kHz AAC narration and visible captions. FFmpeg decoded all 5,130 video frames and the audio stream. Chrome completed normal-speed playback, sought to 0.25, 85 and 169 seconds, and replayed. Representative frames show the workflow, settlement diagram and evidence capture gallery. A separate listening and synchronization review was not performed. The recording accurately shows the empty scheduler panel at capture time. OpenMotion required authentication again during finishing, so the MP4 was rendered locally. The verified private file SHA-256 is `18e08c1b5e770171d43319692b3864b16c0e1071eca3f08cad86e4764ecb14e7`.

## Submission readiness

The public app, public source, verdict proofs, separate eligibility history, wallet-free judge runbook, setup example, attribution and screenshots are prepared. Submission still needs an approved publicly viewable video link and owner approval to submit. The project should be described as a Devnet demonstration with a trusted verifier. Live human review needs a configured allowlist. Real-time streaming needs an operated persistent worker and verified channel delivery. No paid infrastructure was added. [Submission package](HACKATHON_SUBMISSION.md) · [Video transcript](DEMO_VIDEO_SCRIPT.md) · [Acceptance tracker](FINAL_REMEDIATION_TRACKER.md)
