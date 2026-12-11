# Market stream worker

The worker runs in a long-lived Node 22 or newer process. Run it from `web` with `npm run stream:coingecko`. Use a dedicated database role with INSERT, UPDATE and SELECT on `MarketStreamHealth` and INSERT, SELECT and DELETE on `MarketStreamEvent`. Grant no task, settlement, wallet, or other table privileges. Apply application migrations through the normal deployment workflow.

Set these environment variables through the worker host's secret store.

- `COINGECKO_API_KEY` for the key with permitted WebSocket channels.
- `STREAM_DATABASE_URL` for the restricted database role, with encrypted transport where the database is remote.
- `COINGECKO_STREAM_TOKENS` and `COINGECKO_STREAM_POOLS` for explicit comma-separated Solana addresses. The worker accepts up to eight of each.
- `COINGECKO_STREAM_DISCOVERY=true` to opt in to Solana new-token and launchpad events with Analyst or higher access. This broad subscription is off by default.

The worker authenticates in the request header, keeps control frames out of event history, reconnects after connection or heartbeat loss, and batches bounded samples to Postgres. Prices may include reported reserve fields. Candle updates are partial. Trade sender addresses are discarded. Retained stream events are observations for inspection. Only the separate REST and deterministic policy flow can supply settlement evidence. If the worker is offline, scheduled REST still runs. Saved stream samples expire after 48 hours while the worker is active.

Production does not yet operate a persistent process or show a live event for this worker. Verify the actual key's channel delivery before labeling the feed live. A successful connection or a subscription acknowledgement alone does not prove market event delivery. [CoinGecko WebSocket reference](https://docs.coingecko.com/websocket)
