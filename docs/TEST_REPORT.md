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
