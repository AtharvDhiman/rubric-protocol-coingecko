# Security and reliability review

| Area | Control and residual exposure |
| --- | --- |
| Secrets and SSRF | CoinGecko endpoints are server-side, fixed to the Pro HTTPS host, path-allowlisted and use bounded timeouts. Redirects are rejected. Wallet keys remain outside Postgres. |
| Request authorization | Watchlist commands bind wallet, origin, nonce, timestamp and the canonical payload digest. Nonces are unique in Postgres and signatures expire after two minutes. The public scout operator has read-only market authority. |
| Prompt injection and XSS | The assistant's model can propose an allowlisted read-only tool. Arguments are schema checked and token addresses must be present in the incoming request or a named preset. External metadata is rendered as text and is excluded from the intent router and settlement evidence prompt. |
| SQL injection and abuse | Prisma parameters protect database queries. Public research uses aggregate upstream application budgets, timeouts and bounded response limits. Assistant requests have separate per-hour limits. Anonymous callers can still consume the public allocation. |
| Settlement | The poster must seal the rubric and fund its task account. The server checks sealed clause and submission hashes and existing chain state. Market numbers use decimal arithmetic, freshness and identity checks. The authenticated human review route applies the same market gate. |
| Races and reconciliation | Per-task leases limit duplicate work. The Solana program accepts one terminal state. The send path uses preflight and finalized confirmation. The proof page can recompute and compare the on-chain reasoning hash. |
| Privileged verifier | The configured verifier key and upgrade authority remain trusted. Emergency pause, cap and key rotation are existing on-chain/operational controls. See the [verifier runbook](verifier-runbook.md) and [contract review](security-review.md). |
| Data limitations | A valid CoinGecko response is a source observation. It does not establish manipulation resistance, beneficial ownership or calibrated risk. Reviewers can inspect exact inputs and timestamps. |

A network failure can leave the app without a receipt signature even when the program landed a terminal verdict. The program is the money source of truth. The app reconciles terminal state and blocks a second payout. Historical records may depend on manual reconciliation for complete receipt metadata. This review is an engineering self-review. Dependency results and release verification are tracked in [the test report](TEST_REPORT.md).
