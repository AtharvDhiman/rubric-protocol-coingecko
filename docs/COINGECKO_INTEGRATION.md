# CoinGecko integration

| Pro endpoint | Purpose | Cache behavior |
| --- | --- | --- |
| `/onchain/networks/solana/new_pools` | New pool discovery | Three minutes per warm instance |
| `/onchain/networks/solana/trending_pools` | Active pool candidates | Three minutes per warm instance |
| `/onchain/networks/solana/tokens/{mint}` | Exact token policy fields and related pool, or research via `include=top_pools` | Fresh fetch for escrow, one minute for research |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | Combined share of reported top addresses | Five minutes |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/day` | Completed UTC candles for research and 1–90 day replay | Fifteen minutes |
| `/key` | Provider account usage and rate limit, returned only to the authorized operator | On demand |

Onchain market observations are Solana mainnet data. Mint and freeze authorities come from separate finalized Solana RPC reads. Settlement remains on Solana Devnet for the hackathon. Token USD market capitalization, FDV, aggregate volume and selected-pool reserve are separate fields. Pool discovery attributes liquidity and activity to the selected pool.

Default application limits are 400 attempted upstream calls per UTC day and 6,000 per UTC month. These counters measure requests routed through Rubric, including uncertain or failed calls after reservation. They are distinct from the provider's account-level credits. API keys stay server-side.

REST polling is the deployment path. CoinGecko documents persistent WebSocket connections on eligible tiers. A persistent worker and a live socket handshake are outside this Vercel Hobby deployment workflow. [API usage](https://docs.coingecko.com/reference/api-usage) · [New pools](https://docs.coingecko.com/reference/latest-pools-network) · [Token data](https://docs.coingecko.com/reference/token-data-contract-address) · [WebSocket](https://docs.coingecko.com/websocket)
