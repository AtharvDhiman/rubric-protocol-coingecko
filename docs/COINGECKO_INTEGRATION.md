# CoinGecko integration

| Pro endpoint | Purpose | Cache behavior |
| --- | --- | --- |
| `/onchain/networks/solana/new_pools` | New pool discovery | Three minutes per warm instance |
| `/onchain/networks/solana/trending_pools` | Active pool candidates | Three minutes per warm instance |
| `/onchain/networks/solana/tokens/{mint}` | Exact token policy fields and related pool, or research via `include=top_pools` | Fresh fetch for escrow, one minute for research |
| `/onchain/networks/solana/pools/{pool}/trades` | Confirm recent activity for the exact mint when its token response omits a last trade timestamp | Fresh fetch for escrow |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | Combined share of reported top addresses | Five minutes |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/day` | Completed UTC candles for research and 1–90 day replay | Fifteen minutes |
| `/key` | Provider account usage and rate limit, returned only to the authorized operator | On demand |

Onchain market observations are Solana mainnet data. Mint and freeze authorities come from separate finalized Solana RPC reads. Settlement remains on Solana Devnet for the hackathon. Token USD market capitalization, FDV, aggregate volume and selected-pool reserve are separate fields. Pool discovery attributes liquidity and activity to the selected pool. Research also sums available reserves across unique verified returned pools and reports the share from the largest. This subset omits unavailable reserves and cannot establish executable depth or detect all manipulation.

Default application limits are 45 attempts per UTC minute, 400 per day and 6,000 per month. The last 20% is available to settlement and operator account checks. The dashboard shows remaining application requests and UTC-day endpoint reservations, including uncertain or failed calls. A provider rate limit writes a shared retry deadline to Postgres. Application-limit responses carry distinct minute, UTC-day and UTC-month reset times. Response caching and simultaneous request deduplication run in each warm instance. API keys stay server-side. The authenticated account endpoint reported 500 requests per minute and a 500,000 monthly credit allocation.

REST polling is the deployment path. On 11 December at 05:27:20 UTC the authorized production check received an authenticated WebSocket upgrade with HTTP 101 and a valid WebSocket accept hash, then closed the connection. Channel delivery and reconnect behavior were outside that check. The sponsor lists 31 December 2026 as the end of complimentary access. The account response gave no expiry. [Track access](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data) · [API usage](https://docs.coingecko.com/reference/api-usage) · [New pools](https://docs.coingecko.com/reference/latest-pools-network) · [Token data](https://docs.coingecko.com/reference/token-data-contract-address) · [WebSocket](https://docs.coingecko.com/websocket)
## Lower-tier continuity and trade-pattern evidence

Set the server-only `COINGECKO_DEMO_API_KEY` to enable lower-tier continuity. Keep `COINGECKO_API_KEY` set for Pro-first operation. An eligible read can switch to Demo after Pro rejects its credentials or plan, returns a transient service error, or fails to deliver valid JSON. A provider or application rate limit stops the request for both tiers. Research labels Demo origin and charts use only the recorded pool side. Missing holders and candles stay unavailable. The two keys use separate headers and fixed provider origins.

The conserved profile defaults to 15 requests per minute, 100 per day and 2,500 per month. Its scheduled observations have a 120-minute minimum interval. The shared application budgets remain configurable. Demo requests also have a safety cap of 15 per minute and 2,500 per month in either profile. The wallet-signed Scout operator command `check_provider` reports `demoFallback`. Its `observed` status requires a real Demo token response matching the expected mint. `unconfigured` means the deployment lacks a Demo key.

For Research, repeated trade size groups up to 300 reported trades by exact token amount and direction. The metric requires a recent trade and at least 20 distinct valid observations. Verify the caveats in the panel. The same pool trade endpoint has a separate uncached settlement use. Lower-tier fallback and stream events cannot authorize settlement. If required Pro evidence is unavailable, the policy holds escrow.

[Demo endpoint list](https://docs.coingecko.com/demo/reference/endpoint-overview) · [Pool trades reference](https://docs.coingecko.com/reference/pool-trades-contract-address) · [Persistent worker](MARKET_STREAM_WORKER.md)
