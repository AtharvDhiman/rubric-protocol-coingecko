# Implementation status

| Feature | Status | Baseline or next verification |
| --- | --- | --- |
| Solana Devnet escrow, program access controls and existing receipts | Already Implemented | Verify payout and refund records after deployment. |
| CoinGecko research, 30-day OHLCV and top holders | Already Implemented | Live token research responds successfully. |
| Scheduled verifier health and submission recovery | Already Implemented | Production Cron and a finalized background settlement verified before this release. |
| Independent judge and market auditor | Already Implemented | Existing receipt exposes both reviews. |
| Deterministic policy, freshness, provenance and evidence export | In Progress | Require an enforceable sealed format and exact decimal comparison before settlement. |
| Autonomous market discovery, durable jobs and watchlists | Pending | Replace browser-only scheduling with bounded Postgres work. |
| Explainable risk and activity ledger | Pending | Store source-linked observations and report measured counters. |
| Natural language research and judge demo | Pending | Provide read-only tools and explicit signed state changes. |
| P1 replay, notifications, API controls and streaming | Pending | Verify P0 first. |
| Provider account credits, current quota and expiration | Blocked | Runtime key is sensitive. Inspect supported account fields through a protected check. |
