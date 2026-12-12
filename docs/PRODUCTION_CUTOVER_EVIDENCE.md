# PostgreSQL cutover and Long Tail live evidence

## Production database

Vercel production `dpl_DMCucWudyNF82UPk1aoH2PrbFVbe` serves source revision `2c1116e`. The build connected over TLS as the restricted runtime login. It verified zero role memberships; no database, role or schema creation; no table ownership; no migration-journal access; no task or settlement deletion or truncation; and append-only human HOLD receipts. The live PostgreSQL catalog returned zero PUBLIC table, sequence or column grants in the application schema. PUBLIC retains database CONNECT and TEMPORARY and schema USAGE. The pool frontend verified TLS from Vercel. This check does not assert how Neon encrypts internal pool-to-compute traffic.

The separate GitHub migration workflow authenticated over TLS as the Rubric object owner with zero memberships or database ownership, checked 13 migrations and found no pending migrations. The web suite passed 1,075 tests with seven opt-in skips. ESLint, TypeScript, the Linux build and the protected security gate passed. Browser checks on the live demo, agents, review and signed task pages passed at 1440 px and 390 px. The service retains access to application wallet rows under its data model. Authenticated wallet-scoped routes remain the user privacy boundary. The Neon endpoint remains publicly reachable with authentication. Previously built deployments may retain historical owner credentials. Invalidating those credentials needs a separately coordinated owner decision because it would change the rollback path.

[Role change PR](https://github.com/AtharvDhiman/rubric-protocol-coingecko/pull/10) · [Vercel build](https://vercel.com/ayushdhiman9997-8957s-projects/rubric-protocol-coingecko/DMCucWudyNF82UPk1aoH2PrbFVbe) · [Migration workflow](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839921570) · [Security checks](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839891218) · [Web checks](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839891243)

## Settlement verification

The deployed evidence endpoint matched independently retrieved finalized Solana Devnet payout and refund digests. The payout credited 0.98 test USDC to the worker and 0.02 to the fee account at slot 531906836. The refund credited 1.00 test USDC at slot 531906898. The signed human HOLD receipt independently passed Ed25519 verification and the finalized escrow still contained 1.00 test USDC. These are rechecks of existing transactions. An initial evidence smoke request returned 503. Immediate direct checks and the subsequent end-to-end proof checks passed. The isolated database exercise verified task and settlement writes under the new grants, and the post-cutover live scheduled runs verified persistent production writes.

[Payout](https://rubric-protocol-coingecko.vercel.app/task/cmxiz8vjq000008jw12to7xkf) · [Refund](https://rubric-protocol-coingecko.vercel.app/task/cmxiz97xd000007l5wn45ffu5) · [Signed human HOLD](https://rubric-protocol-coingecko.vercel.app/task/cmxizb118000107l5ieg548ge)

## Unattended Scout and CoinGecko

On 12 December 2026 at 06:58:15 IST the Vercel schedule started public run `cmxjqk69p000008l056ivf83o`. Dispatch `schx_0T8S75ZBS3FCGZ2SDMXWTRJXDB` had one due job, one completion, zero failures and 17 persisted market snapshots. It finished in about 1.2 seconds, after a 13-minute scheduling delay. Two earlier post-cutover runs also each persisted 17 snapshots. These sampled successes establish unattended execution on the scoped runtime. They do not provide continuous uptime coverage.

On 12 December 2026 at 08:35 IST, production research returned HTTP 200 and attributable fresh Pro REST observations for both WOJAK and SOL, with three pools reported for each mint. The existing cache, bounded retries, metering and HOLD-on-missing-evidence remain in use. The team has no separate Demo credential, so deployed live fallback remains unverified. The sponsor's complimentary Analyst access expires 31 December 2026.

[Scheduler history](https://rubric-protocol-coingecko.vercel.app/agents#scheduler-provenance) · [Token research](https://rubric-protocol-coingecko.vercel.app/research) · [Sponsor API access terms](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data)

## Usage evidence

The aggregate 11 December production sample counted 19 signed Scout configure or run actions across six distinct wallet addresses. This includes operator or test activity. Wallet addresses cannot establish unique people, independent adoption or retention. A GitHub repository view provides a separate interest signal. Independent tester feedback remains unavailable. No wallet IDs or private records were retained for this count.

## Submission scope

The [hackathon brief](HACKATHON_SUBMISSION.md) links the pre-existing October escrow baseline, the first December market feature commit and the exact judging evidence. The release is conditionally ready for a Devnet submission under the remaining accepted security scope. Independent adoption and verified lower-tier fallback remain open.
