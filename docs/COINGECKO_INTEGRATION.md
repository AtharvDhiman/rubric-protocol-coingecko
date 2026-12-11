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

Onchain market observations are Solana mainnet data. Mint and freeze authorities come from separate finalized Solana RPC reads. Settlement remains on Solana Devnet for the hackathon. Token USD market capitalization, FDV, aggregate volume and selected-pool reserve are separate fields. Pool discovery attributes liquidity and activity to the selected pool.

Default application limits are 45 attempts per UTC minute, 400 per day and 6,000 per month. The last 20% is available to settlement and operator account checks. The dashboard shows remaining application requests and UTC-day endpoint reservations, including uncertain or failed calls. A provider rate limit writes a shared retry deadline to Postgres. Response caching and simultaneous request deduplication run in each warm instance. API keys stay server-side. The authenticated account endpoint reported 500 requests per minute and a 500,000 monthly credit allocation.

REST polling is the deployment path. The sponsor lists WebSocket access and 31 December 2026 expiration for the complimentary access. The configured key's account response omitted expiration, and Rubric has no persistent worker for live socket verification. [Track access](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data) · [API usage](https://docs.coingecko.com/reference/api-usage) · [New pools](https://docs.coingecko.com/reference/latest-pools-network) · [Token data](https://docs.coingecko.com/reference/token-data-contract-address) · [WebSocket](https://docs.coingecko.com/websocket)
