# Judge walkthrough

1. Open [/demo](https://rubric-protocol-coingecko.vercel.app/demo) without a wallet. Follow the discovery link to the latest completed scheduled or operator-triggered report.
2. Open a pool and compare the reported reserve, activity, market cap and FDV. Inspect the weighted risk factors and missing coverage. Open the CoinGecko source and Solana mint links.
3. In Ask Rubric, use the discovery or SOL/WOJAK example. A live request reuses a fresh cache entry when available and shows the original retrieval timestamp.
4. Open the payout and refund replays. The public task receipt and Explorer prove actual Devnet movement. Use Verify evidence hash to compare the canonical published payload with the hash in the program account.
5. Review the missing-evidence scenario. It evaluates the same deterministic code with no market observation and returns HOLD without funds.
6. Open [execution history](https://rubric-protocol-coingecko.vercel.app/agents#execution-history) for the public scout. A wallet is required only to persist or run its own watchlist, or to seal a funded task.
7. Optional. Use [historical replay](https://rubric-protocol-coingecko.vercel.app/replay) for a USD close threshold over completed daily candles.
