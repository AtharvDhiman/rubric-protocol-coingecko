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
