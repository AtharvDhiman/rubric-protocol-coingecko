# Test report

## Baseline on 10 December 2026

| Check | Result at `823859b` |
| --- | --- |
| Web tests | 928 passed, 7 skipped, 0 failed in 37 files |
| ESLint | Passed |
| TypeScript | Passed |
| Production build | Passed |
| Live research | WOJAK returned 3 CoinGecko pools and a source timestamp |
| HTTP samples | Home 717 ms, research 791 ms, Stats 3,346 ms, verifier health 1,466 ms |

HTTP figures are single uncached client-side request duration samples. These are not LCP or percentile measurements. The first live release under this plan will report matching measurements and Devnet evidence separately.

## Release candidate

The release candidate passed 951 web tests in 42 files. Seven tests remain skipped in the existing suite. Lint with zero warnings, type checking and a local production build passed. The protected Vercel preview rendered the three new primary routes. Its temporary automation bypass was revoked after the smoke checks.

Production dependency audit moved from 123 findings, including four critical, to 32 findings with zero critical, 15 high and 17 moderate. The release uses Next.js 16.5.1, updated schema validation, compatible transitive patches and direct Phantom and Solflare packages. The remaining audit findings include upstream Anchor, SPL Token and Prisma dependencies. Automatic major downgrades were excluded from this release.

| Baseline Chrome metric | Home | Research | Stats |
| --- | ---: | ---: | ---: |
| Largest contentful paint | 960 ms | 540 ms | 1,984 ms |
| DOM content loaded | 297 ms | 209 ms | 1,935 ms |

Chrome readings are single desktop samples with a fresh browser page. They are sensitive to cold starts and network timing.

## Production verification

| Check | Observed result |
| --- | --- |
| Web suite | 952 passed, 7 skipped, 0 failed in 42 files |
| Lint, type check, build and migration | Passed locally and on Linux CI. Vercel Production applied the additive migration. |
| Market Scout run | The public operator run persisted 17 observations. A subsequent on-demand invocation of the registered Vercel Cron handler completed in 0.8 s. Its run brought public history to 34 observations and 16 distinct discovered tokens. |
| Signed watchlist | Real signed save, duplicate nonce rejection, pause, resume, read and persisted observation. Restored the test watchlist to paused afterward. |
| Live browser | The desktop and mobile pages rendered at 1,440 and 390 px without horizontal overflow. Live assistant comparison and historical replay passed. |
| Failure handling | A live token response omitted the trade timestamp and the escrow held. After the related pool-trades fallback was deployed, the same submission settled. Unit and integration tests cover stale data, malformed identity, 429, provider outage, conflicting decisions, signed request replay, interrupted jobs and leases. |
| Dependency audit | 32 production dependency findings, zero critical, 15 high and 17 moderate. |
| Upstream requests | Dashboard recorded 35 metered attempts at the time of the Cron verification. The account endpoint reported 500,000 monthly credits and 500 RPM. |

[Green Linux CI](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48586955771/job/149296024810) · [Production deployment](https://vercel.com/ayushdhiman9997-8957s-projects/rubric-protocol-coingecko/E6qAtRVoYZ21utpLTzdnGVnFVjGF) · [Live execution history](https://rubric-protocol-coingecko.vercel.app/agents#execution-history)

| Version 1 check | Observed USD volume | Finalized token movement | Evidence |
| --- | ---: | --- | --- |
| At least $1,000 | $11,380.8846844501 | Worker received 0.98 test USDC | [Verified evidence](https://rubric-protocol-coingecko.vercel.app/api/tasks/cmxhqmwb1000008jynbf66egz/evidence) · [Solana Devnet](https://explorer.solana.com/tx/cpXJc9y5ETaw1q6Gm7eMTLnNqhpjuqDF2ARHeKfK1kyMNuMXHACsm1Qkay9T4Xa2KFt1ti5kqNx2xUKCeRqy4h6?cluster=devnet) |
| At least $100,000,000 | $11,386.2927512228 | Poster recovered the full 1.00 test USDC | [Verified evidence](https://rubric-protocol-coingecko.vercel.app/api/tasks/cmxhquef1000008lc9mgq5mkq/evidence) · [Solana Devnet](https://explorer.solana.com/tx/iryjQp8RrHDqsjdUkUgk2YxkMNDqfkVa4gcEVa3fHpbjEqt8jket5K17fPPCd3yqu3eLkenKaPMgp1741EWCq1d?cluster=devnet) |

| Single-sample production LCP | Before | After initial rollout |
| --- | ---: | ---: |
| Home | 960 ms | 1,380 ms |
| Research | 540 ms | 1,056 ms |
| Stats | 1,984 ms | 772 ms |

These single observations do not establish percentile improvements. Instrumented coverage and load-test percentiles were not measured.

## Continuation verification

The focused P0 run passed 80 tests covering settlement recovery, both ruling routes, the verifier monitor and Scout job recovery. The expanded suite covers the signed inbox boundary, archived comparison replay and Retry-After parsing. Applied all seven migrations to isolated PGlite and checked the pending-settlement partial unique index, task foreign key, a retry after expiry and notification deduplication per wallet.

The settlement repair retains the signed transaction signature, last valid block height and exact verdict before sending. Recovery requires finalized signature status and the same on-chain reasoning hash before publishing a receipt.

| Check | Observed result |
| --- | --- |
| First continuation release | 963 passing tests, 7 skipped and 0 failures. Lint, type checks and production build passed. [Linux CI](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48591953664) · [Vercel deployment](https://vercel.com/ayushdhiman9997-8957s-projects/rubric-protocol-coingecko/DXDgPbjiBEL6XregpkfRNeTVfJRM) |
| New payout | WOJAK 24-hour reported volume was $9,857.1040295074 against a $1,000 floor. Finalized payout added 0.98 test USDC to the worker. The evidence route returned a finalized journal record and matching evidence digest, exact comparison and freshness. [Task](https://rubric-protocol-coingecko.vercel.app/task/cmxhrqa2s000007l6e207wzm3) · [Evidence](https://rubric-protocol-coingecko.vercel.app/api/tasks/cmxhrqa2s000007l6e207wzm3/evidence) · [Solana Devnet](https://explorer.solana.com/tx/4WqAdPqe6RSk4Xu1RzDs5HpLbUbi8nJTbuiLE37W6nxT6xRpJvd4vXcufN3NV2AJ1NAb1FYMd1QZZfTVGgoaYWXy?cluster=devnet) |
| Legacy compatibility | The existing payout and refund retained their original finalized signatures and matched their on-chain evidence hashes. Their archived comparisons replay successfully. Original evaluation time is absent in these two legacy records. |
| Wallet inbox | A signed private Scout run yielded 17 live observations. The signer read and acknowledged a market notice and then paused the test watchlist. The Devnet worker separately read and acknowledged the settlement notice with a wallet-signed command. |
| Production heartbeat | Vercel's manual Run control invoked the registered Scout Cron route. The dashboard persisted completion at 16:26:00 UTC on 10 December, with zero due watchlists. This exercise observed the real handler on demand. The independent clock-driven trigger remains unobserved. |
| Dashboard and recovery follow-up `cac8923` | 968 passed, 7 skipped and 0 failed in 46 test files. Lint with zero warnings, TypeScript and production build passed. The seven skipped tests are opt-in live judge calls. |
| Dependency audit | The current production dependency tree reports 0 critical, 15 high and 17 moderate findings. |

### Settlement-critical coverage

The isolated Vitest V8 run for `market-policy.ts`, `archived-market-replay.ts` and `settlement-attempt.ts` recorded 98.93% line coverage and 94.97% branch coverage across those three modules. The policy alone reached 100% of lines and branches. Recovery reached 100% of lines and 87.23% of branches. This measurement covers the named modules and uses mocked failure injection for RPC behavior. The Devnet proof above used the deployed application and genuine market data.

### Dashboard release on 11 December 2026

The protected preview rendered Market Scout with the explicit storage-unavailable state. The production alias then loaded 34 observations, 17 distinct analyzed mints and 16 discovered mints. Public records showed six finalized verdicts, four payouts, two refunds and zero current holds. The account-independent application meter recorded 51 UTC-month reservations at the time of the check. [Preview](https://vercel.com/ayushdhiman9997-8957s-projects/rubric-protocol-coingecko/5AdF9awPBCu1kg9tDGHNJ4H6NoWs) · [Production deployment](https://vercel.com/ayushdhiman9997-8957s-projects/rubric-protocol-coingecko/76Qamsd8UAZzLdSGiSydJKfsayM9) · [Linux CI](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48711981718)

The failed-run filter kept the completed leaderboard visible. The inclusive date filter kept the matching verdict on 10 December and excluded it for an out-of-range date. The dashboard rendered six evidence links at 1,440 and 390 pixels without horizontal overflow. Demo, research, price replay and docket returned HTTP 200. An unauthenticated Scout Cron request returned HTTP 401. All three documented evidence exports downloaded successfully and retained their saved signatures and matching on-chain hashes.

| Route and revision | Median HTTP response | 95th percentile |
| --- | ---: | ---: |
| Market Scout before the dashboard update | 498 ms | 632 ms |
| Market Scout after the dashboard update | 535 ms | 1,772 ms |
| Guided demo after the dashboard update | 94 ms | 141 ms |

Each sample used 15 serial production requests after one warm-up from the same client. The nearest-rank 95th percentile is the slowest observation at this sample size. Market Scout was slower in this sample. The measurement includes network and server timing. Sustained-load, database, bundle and cache-hit benchmarks remain unmeasured.

## Independent audit on 11 December 2026

The [submission-readiness audit](SUBMISSION_READINESS_AUDIT.md) records the independent source and live checks. The post-fix web suite passed 986 tests with seven optional judge cases skipped. The default Anchor suite passed 49 tests with the two grace-only cases pending. The short-grace suite passed all 51, including after fixing the generated account types in the test harness. The audit checked database migration SQL on PostgreSQL 18 and independently verified four finalized Devnet transactions against Solana RPC.
## Final remediation verification

The [final audit](FINAL_HACKATHON_AUDIT.md) records the current Linux CI, desktop and mobile tests, rechecked Devnet receipts, production latency sample, application cache sample, isolated PostgreSQL retention validation and local Anchor liveness tests.
## Competitive release on 11 December 2026

| Check | Outcome |
| --- | --- |
| Baseline and final web | Baseline 1,007 passed with seven opt-in skips. Final 1,032 passed across 58 files with seven opt-in live judge tests skipped. |
| Build and validation | ESLint with zero warnings, TypeScript, Prisma validation, Next production build and clean Linux dependency install passed. The release CI passed. |
| Database | Applied 12 migrations in isolated PostgreSQL 18. Verified the scheduler evidence fields and index, including historical null counts. |
| Solana | New isolated Agave 3.1.10 validator run passed all 51 short-grace tests. The shared Devnet deployment was not modified. Official Devnet RPC rechecked the original payout and refund against the matching app evidence digests. |
| Desktop and mobile | Chrome passed the wallet-free workflow, motion preference, decision branches, research export hash, signed-rule draft link, and no horizontal overflow. The guided demo passed 30 automated axe rules on each viewport with no reported violations. Color contrast remained a manual check. |
| Optional adapters | The Cloudflare clock and two WebSocket protocol fixtures passed. Telegram's opt-in private-chat, retry, uncertain result, and duplicate-suppression tests used controlled fixtures. Demo CoinGecko fallback was tested with controlled responses. |
| Production | Vercel success for application revision 809910c. The alias returned the new clock and risk intelligence content. Real signed watchlist evidence and the two finalized receipts are detailed in the re-audit. |

[Competitive re-audit](ULTIMATE_HACKATHON_AUDIT.md) · [Vercel](https://vercel.com/ayushdhiman9997-8957s-projects/rubric-protocol-coingecko/8JXoAEfgwfLminJRr2Nf4cW2UrWg) · [CI](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48778790165)

Production Chrome tested actual risk methodology and download at 1,440 and 390 pixels. The desktop lookup returned fresh REST and the mobile lookup returned cached REST for the same 12:05:22 UTC observation. Both export hashes recomputed. The end-to-end smoke took 7.50 seconds on desktop and 3.10 seconds on mobile, including navigation, research, verification and download; these are individual workflow observations. The latest Vercel clock entry took 0.9 seconds for its one due job. Repeated clock dispatch throughput, retry rates and continuous stream uptime are unmeasured.

## P0 security and shared Devnet follow-up

The security release required and passed the GitHub web and security gates. The follow-up suite passed 1,048 tests with seven opt-in live judge tests skipped. Chromium at 1440 px and 390 px loaded five production routes with the expected headers and no browser errors, enforced CSP violations or horizontal overflow. The guided demo passed 30 automated axe rules on each viewport. The isolated ZAP baseline reported two medium inline CSP findings. [Security checks](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48784251083) · [Security scope and tests](PENETRATION_TEST_REPORT.md)

The exact locked SBPF v3 release passed 50 isolated cases, including an escrow conservation test across nine amounts. Devnet finalized the upgrade at slot 531906453. Finalized RPC verified new create, submit, approve, refund and held-task evidence. The HOLD case retained 1.00 test USDC in escrow. [Transaction evidence](DEVNET_LIVENESS_RELEASE.md)

## Scheduler and reviewer production follow-up

Production revision 4ba0828 passed 1,056 web tests, with seven opt-in skips, and the required protected-branch security checks. The half-hour scheduler recorded two successful provider-verified scheduled dispatches, each with zero due jobs. Two earlier fallback dispatches each completed one due public Scout job. The active CoinGecko key delivered one validated SOL price event in the signed production probe, with no continuous-worker uptime claim. The approved reviewer passed live eligibility and the endpoint returned 401 without their signature and 403 for an unlisted wallet.

Three standalone protocol and worker fixture tests passed. The new PostgreSQL grant template was applied to an isolated database. The dedicated role could upsert stream health and insert, read and delete stream events. Permission checks confirmed no Task or SettlementAttempt rights, no stream-event update and no stream-health delete. The validation used synthetic rows.

## Signed human review and Demo fallback regression

The web suite passed 1,064 tests across 62 files, with seven opt-in tests skipped. The focused review and CoinGecko suites passed 84 tests using generated reviewer keys and controlled provider responses. All 13 Prisma migrations applied to an isolated PostgreSQL 18 database. Chromium exercised the reviewer form against a local copy of the genuine held Devnet task using a generated reviewer key, isolated Postgres and read-only Devnet RPC. It submitted, retrieved and independently verified the saved HOLD receipt. The finalized Solana task still read as submitted and the local record had no settlement signature. Provider tests verify Demo provenance, rate limits and settlement separation. A genuine signed production receipt and a live Demo response require the authorized reviewer and a separately issued Demo key.

## Final release security verification

Production revision `e9189ad` passed its protected pre-merge checks. The isolated web suite passed 1,073 tests across 64 files, with seven opt-in judge cases skipped. The current Devnet executable passed 50 tests on Agave 4.4.1, with two short-grace-only cases skipped. Thirteen migrations and the stream role grants passed in isolated PostgreSQL 18. Local and production browser evidence and ZAP results appear in the [final release security report](FINAL_RELEASE_SECURITY_VERIFICATION.md).

## Targeted security closure

The latest candidate passed 1,075 tests across 65 web test files, with seven opt-in skips, plus ESLint, TypeScript and the production build. The Vercel Linux build checked 35 server traces and found no native bigint-buffer loader. Passive ZAP returned zero alerts on five isolated routes. Desktop and mobile production smoke checks and isolated Phantom and Solflare signing fixtures passed. The production reviewer HOLD, finalized payout and finalized refund were independently reverified. [Closure evidence](FINAL_RELEASE_SECURITY_VERIFICATION.md) · [Required security checks](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48832038244)

## December 12 submission closure

Protected Linux CI on `2c1116e` passed Prisma validation, ESLint, TypeScript, 1,075 web tests across 65 files with seven opt-in skips, and the production build. CodeQL, static and secret analysis, dependency analysis and the protected release gate passed. The post-cutover migration check examined 13 migrations with zero pending. [Web run](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839891243) · [Security run](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839891218) · [Migration run](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839921570)

The latest available Anchor release run used the exact shared Devnet SBPF v3 executable on isolated Agave 4.4.1. It passed 50 cases with two short-grace-only tests skipped. A previous short-grace build passed 51 then-existing cases. The documentation update did not rebuild or redeploy the program. [Release test scope and finalized upgrade](DEVNET_LIVENESS_RELEASE.md)
