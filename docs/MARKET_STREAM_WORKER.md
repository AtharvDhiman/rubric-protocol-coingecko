# Market stream worker

The worker runs in a long-lived Node 22 or newer process. Run it from `web` with `npm run stream:coingecko`. Use a dedicated database role with INSERT, UPDATE and SELECT on `MarketStreamHealth` and INSERT, SELECT and DELETE on `MarketStreamEvent`. Grant no task, settlement, wallet, or other table privileges. Apply the [scope template](../infra/market-stream/grant-worker.sql) with `psql -v stream_role=<dedicated_login> -f infra/market-stream/grant-worker.sql` after creating a dedicated login. Inspect any inherited memberships and PUBLIC grants separately. Apply application migrations through the normal deployment workflow.

Set these environment variables through the worker host's secret store.

- `COINGECKO_API_KEY` for the key with permitted WebSocket channels.
- `STREAM_DATABASE_URL` for the restricted database role, with encrypted transport where the database is remote.
- `COINGECKO_STREAM_TOKENS` and `COINGECKO_STREAM_POOLS` for explicit comma-separated Solana addresses. The worker accepts up to eight of each.
- `COINGECKO_STREAM_DISCOVERY=true` to opt in to Solana new-token and launchpad events with Analyst or higher access. This broad subscription is off by default.

The worker authenticates in the request header, keeps control frames out of event history, reconnects after connection or heartbeat loss, and batches bounded samples to Postgres. Prices may include reported reserve fields. Candle updates are partial. Trade sender addresses are discarded. Retained stream events are observations for inspection. Only the separate REST and deterministic policy flow can supply settlement evidence. If the worker is offline, scheduled REST still runs. Saved stream samples expire after 48 hours while the worker is active.

On 11 December at 14:07 UTC, the wallet-authorized production provider check captured a validated SOL price event using the deployed CoinGecko key. The bounded probe reuses the worker's channel parser and exits on its first sample. Continuous production operation still requires an isolated host and scoped credentials. A Vercel Daemon pilot would need a separate project because its build and runtime inherit that project's environment. [Daemon environment](https://vercel.com/docs/daemons#environment-variables-and-oidc) · [Hobby limits](https://vercel.com/docs/daemons/limits) [CoinGecko WebSocket reference](https://docs.coingecko.com/websocket)
