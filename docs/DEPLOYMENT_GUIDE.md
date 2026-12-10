# Deploying the Long Tail release

1. Clone `AtharvDhiman/rubric-protocol-coingecko`. The Next.js root is `web`. Install with `npm ci`, create local environment values from `web/.env.example` and run `npx prisma migrate deploy` against a local or isolated test database.
2. Verify `npm test`, `npm run lint -- --max-warnings=0`, `npm run typecheck` and `npm run build` from `web`. The GitHub workflow runs these checks without production secrets.
3. Push the release branch to the CoinGecko repository and inspect its Vercel preview. Set separate preview credentials and an isolated database for live preview data when available. The production migration script uses the unpooled URL only in Production.
4. Keep the existing production Devnet program ID, test USDC mint, verifier, Gemini and CoinGecko configuration. Set a random `CRON_SECRET` as a Vercel Secret. An optional `MARKET_OPERATOR_ADDRESS` authorizes one existing wallet to trigger shared market research and inspect API entitlement.
5. Advance the Git production branch, confirm the additive migration in Vercel logs, and check the custom production alias. Inspect both cron definitions. The verifier monitor uses 06:00 UTC and the market scout 07:00 UTC each day.
6. To trigger the public scout with the authorized operator, set `APP_URL` and `SIGNER_KEYPAIR_PATH`, then run `npx tsx scripts/run-public-scout.mjs` from `web`. This command signs a read-only market request.
7. To prove a funded verdict, run the documented Devnet-only `scripts/prove-deployment.mjs` with funded test wallets, test USDC and a confirmed mint. Validate the task receipt, finalized transaction and evidence hash.

For rollback, restore the previous verified Vercel production deployment and Git-revert the relevant web commits through the regular release workflow. Leave additive tables in place. Verify which cron definitions are active after a rollback. Avoid dropping data or changing the program authority during a web rollback.
