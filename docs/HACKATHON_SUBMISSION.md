# Long Tail submission

Rubric helps Solana teams screen emerging tokens and settle funded work under criteria they sealed before submission. The Market Scout captures CoinGecko observations with timestamps and sources. When a wallet funds a versioned market policy, exact decimal checks govern the market clause, and a public receipt can verify the verdict digest against the Devnet task account.

- [Guided demo](https://rubric-protocol-coingecko.vercel.app/demo)
- [Public Market Scout](https://rubric-protocol-coingecko.vercel.app/agents)
- [Token research](https://rubric-protocol-coingecko.vercel.app/research)
- [Version 1 payout proof](https://rubric-protocol-coingecko.vercel.app/task/cmxhqmwb1000008jynbf66egz)
- [Version 1 refund proof](https://rubric-protocol-coingecko.vercel.app/task/cmxhquef1000008lc9mgq5mkq)
- [Journaled payout with verified policy replay](https://rubric-protocol-coingecko.vercel.app/task/cmxhrqa2s000007l6e207wzm3)
- [Public repository](https://github.com/AtharvDhiman/rubric-protocol-coingecko)

The October baseline already included generic Solana escrow, sealed rubrics and verifier-controlled settlement. The first separate Long Tail feature commit on 9 December 2026 at 15:56 IST introduced the CoinGecko evidence adapter. The December work added holder and historical data, independent market reviews, scheduled recovery, durable discovery and deterministic market evidence. [October source tree](https://github.com/AtharvDhiman/rubric-protocol-coingecko/tree/dbe6d188a6ff347551bbe4af91fac94401696069) · [First market feature commit](https://github.com/AtharvDhiman/rubric-protocol-coingecko/commit/67094f460ee7efa16c8e92d3730ff3fdd08fd598) · [Changes since the October baseline](https://github.com/AtharvDhiman/rubric-protocol-coingecko/compare/dbe6d188a6ff347551bbe4af91fac94401696069...main)

The 2:04 judge demo is available on YouTube to anyone with the link. The updated 2:32 cut adds an unattended Scout run, signed human HOLD and production role separation. The [shot list and transcript](DEMO_VIDEO_SCRIPT.md) describe the original flow. [Judge video](https://youtu.be/gz985vMGhL8) · [Track requirements](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data)

The listing deadline is 15 December 2026 at 23:59:59 UTC, which is 16 December at 05:29:59 IST. The organizer lists results for 22 December.

## Subjective release assessment

| Dimension | Assessment |
| --- | --- |
| Agent autonomy | The active 30-minute Vercel schedule and legacy fallback supplied four unattended dispatches in the verified sample. The fallback completed two scheduled public research jobs. The public history distinguishes real dispatch from completed due work. |
| CoinGecko utilization | New and trending pools, token detail, holders, OHLCV and pool trades feed distinct decisions. |
| Solana integration | Real signed escrow, independent mint-authority reads, finalized payout and refund, and verified on-chain digests. |
| Innovation and usefulness | Connects a discovery report to an inspectable acceptance condition that a team can seal with funded work. |
| Execution and security | Positive, negative and missing-data cases were observed. Residual upstream advisories and a trusted verifier constrain the production security claim. |
| UI, demo and documentation | A wallet-free user journey and proof links work on desktop and mobile. The judge video is published. Superteam submission remains pending. |

The 11 December [submission-readiness audit](SUBMISSION_READINESS_AUDIT.md) records the baseline assessment. The later [production cutover and live proof](PRODUCTION_CUTOVER_EVIDENCE.md) document narrower database access, fresh autonomous execution, verified settlement receipts and the limits of the usage evidence.

The shared Devnet upgrade and fresh payout, refund and HOLD evidence are recorded in the [release verification](DEVNET_LIVENESS_RELEASE.md). Production release checks and findings are in the [security assessment](FINAL_SECURITY_AUDIT.md).

## What was built from 1 December

The generic escrow program, general-purpose verifier and original Rubric application predate the track. The separate market feature starts with [`67094f4`](https://github.com/AtharvDhiman/rubric-protocol-coingecko/commit/67094f4). Its implementation and verification commits are listed below. The feature was built during the sponsor's date window, and eligibility also depends on owner and organizer requirements for a single entry and regional participation.

| Area | Relevant December commits |
| --- | --- |
| Market evidence adapter, sealed policies and research | `67094f4`, `3a15bb4`, `7424fe4`, `08f0745`, `f11530c`, `d8d530e`, `69562fd`, `03ace55`, `b9b1b2c` |
| Real market verification, automation and replay | `367eb6a`, `823859b`, `20d581c`, `165291f`, `5928391`, `a5dde18`, `cac8923`, `153c80e`, `92d8893`, `afa997d` |
| Signed clock dispatch, guided workflows and follow-up hardening | `467eb0f`, `6d5aea8`, `2bb17fb`, `23a0aa8`, `9557d2a`, `f74ff91`, `7e79725`, `a038efd` |

The [competitive re-audit](ULTIMATE_HACKATHON_AUDIT.md) gives the current 9.1/10 assessment and traces each verified result. [Full upgrade tracker](FINAL_COMPETITIVE_UPGRADE_TRACKER.md)
The competitive follow-up shipped in 3aac575, b5fd4da, 0d045fc, 24ace31 and 809910c. It added scheduler evidence, monitoring controls, risk research, optional workers and signed reviewer attestations. [Eligible December history](https://github.com/AtharvDhiman/rubric-protocol-coingecko/commits/main/)
