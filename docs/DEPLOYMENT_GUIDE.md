# Deploying the Long Tail release

1. Clone `AtharvDhiman/rubric-protocol-coingecko`. The Next.js root is `web`. Install with `npm ci`, create local environment values from `web/.env.example` and run `npx prisma migrate deploy` against a local or isolated test database.
2. Verify `npm test`, `npm run lint -- --max-warnings=0`, `npm run typecheck` and `npm run build` from `web`. The GitHub workflow runs these checks without production secrets.
3. Push the release branch to the CoinGecko repository and inspect its Vercel preview. Set separate preview credentials and an isolated database for live preview data when available. The production migration script uses the unpooled URL only in Production.
4. Keep the existing production Devnet program ID, test USDC mint, verifier, Gemini and CoinGecko configuration. Set a random `CRON_SECRET` as a Vercel Secret. An optional `MARKET_OPERATOR_ADDRESS` authorizes one existing wallet to trigger shared market research and inspect API entitlement.
5. Advance the Git production branch, confirm the additive migration in Vercel logs, and check the production alias. GitHub dispatches market work at minutes 07, 22, 37 and 52. The scheduler verifies the job's short-lived GitHub OIDC token, including the exact repository and workflow identity and the schedule event. Verify the jobs under GitHub Actions and their recorded dispatch IDs in Market Scout. Each cron expression identifies its nominal minute. Rubric records GitHub's run creation and estimates the schedule window in UTC. Delays longer than an hour can make that estimate ambiguous. A job rerun is displayed separately from a first-attempt clock event. The Vercel verifier monitor and Scout fallback still run at 06:00 and 07:00 UTC.
6. To trigger the public scout with the authorized operator, set `APP_URL` and `SIGNER_KEYPAIR_PATH`, then run `npx tsx scripts/run-public-scout.mjs` from `web`. This command signs a read-only market request.
7. To prove a funded verdict, run the documented Devnet-only `scripts/prove-deployment.mjs` with funded test wallets, test USDC and a confirmed mint. Validate the task receipt, finalized transaction and evidence hash.

For rollback, restore the previous verified Vercel production deployment and Git-revert the relevant web commits through the regular release workflow. Leave additive tables in place. Verify which cron definitions are active after a rollback. Avoid dropping data or changing the program authority during a web rollback.

## Optional independent Scout clock

The production app already has the daily Vercel fallback. A separate Cloudflare Worker can dispatch Scout at minutes 12, 27, 42 and 57 when an owner-operated Workers Free account is available. The repository contains its deployable source and fixture test in [infra/scout-clock](../infra/scout-clock). It does not use Vercel's settlement-monitor credential.

1. Configure `SCOUT_WORKER_SECRET` as the same dedicated, random secret (at least 32 characters) in Vercel Production and the Worker. Use the provider secret stores. Keep the system `CRON_SECRET` separate.
2. After reviewing `infra/scout-clock/wrangler.toml`, deploy from that directory using your existing Workers Free account. No public HTTP route is required. The Worker signs its scheduled slot and calls only the read-only Scout endpoint.
3. Verify a genuinely scheduled Worker invocation under Cloudflare's trigger history and match the timestamp and dispatch ID in [/agents](https://rubric-protocol-coingecko.vercel.app/agents#scheduler-provenance). The local Worker test is a fixture. A successful dispatch with no completed due job is still a clock observation only.

GitHub's OIDC credential and the Worker credential are rejected by the settlement monitor. Vercel's native cron uses the existing provider-managed `CRON_SECRET` across both Vercel cron routes. Keep that credential in Vercel.
