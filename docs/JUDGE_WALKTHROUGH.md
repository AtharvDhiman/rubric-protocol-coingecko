# Judge walkthrough

1. Open [/demo](https://rubric-protocol-coingecko.vercel.app/demo) without a wallet. The four linked stages map the path from discovery to settlement. Use Discover to inspect the latest completed public report and its saved observation timestamp.
2. Open a pool and compare the reported reserve, activity, market cap and FDV. Inspect the weighted risk factors and missing coverage. Open the CoinGecko source and Solana mint links.
3. In Ask Rubric, run the discovery example, then select **Monitor WOJAK liquidity**. Follow the unsigned draft to verify its mint and interval. A wallet signature is required to persist the rule or read its private alerts.
4. Open Settle and inspect the finalized payout and refund receipts. The public task receipt and Explorer prove actual Devnet movement. Use Verify evidence hash to compare the canonical published payload with the hash in the program account.
5. Follow the decision diagram for approval, HOLD and rejection. The missing-evidence scenario evaluates deterministic policy with no market observation and returns HOLD without funds.
6. Open [scheduler provenance](https://rubric-protocol-coingecko.vercel.app/agents#scheduler-provenance) for GitHub clock dispatches and inspect the public Scout history. A tick may have zero due jobs. The operator and clock have distinct provenance. A wallet is required only to persist or run its own watchlist, or to seal a funded task.
7. Optional. Use [historical replay](https://rubric-protocol-coingecko.vercel.app/replay) for a USD close threshold over completed daily candles.
