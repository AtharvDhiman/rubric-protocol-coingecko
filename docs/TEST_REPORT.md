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
