# Penetration test report

11 December 2026. This report records controlled security regressions and passive checks. Scope was the Long Tail codebase, an isolated local app and Agave validator, and read-only checks of the owned public deployment. No active exploit campaign, distributed load exercise or Mainnet transaction was performed.

| Method | Evidence |
| --- | --- |
| Application regressions | Mocked RPC and route tests check exact receipt association, failed transactions, stale/oversized input, concurrent task updates and bounded request budgets. Existing coverage addresses nonce replay, invalid reviewers, source identity, malformed market evidence, provider outages and HOLD. |
| ZAP 2.17.1 | Passive automation visited five fixed local GET endpoints. The first hardened build produced three Medium CSP findings involving inline scripts, inline styles and broad resource origins. The second five-route pass reported two Medium inline CSP findings and no wildcard, high or critical finding. Desktop and mobile browsers reported no enforced CSP violation on five normal routes. |
| Semgrep 1.189.0 | OWASP and security-audit rules scanned the tracked web and program tree. Two detections were fixed loopback HTTP calls in a local browser fixture. Targeted re-scan after documenting those calls returned zero findings. Rust behavior is covered by Anchor tests and Rust dependency scanning. |
| Gitleaks 8.30.1 | Full-history scan of 169 commits returned one candidate. It matched an exact public mint in a sealed policy example. The rule exception records the single historic location. |
| Package scans | npm audit ran on both npm graphs, OSV-Scanner cross-checked lockfiles, and Cargo audit ran on the exact Rust release lock. Findings and reachability are in the [security assessment](FINAL_SECURITY_AUDIT.md). |
| Solana behavior | The exact SBPF v3 release passed 50 isolated Anchor cases with two short-grace-only cases skipped. Its bounded invariant case conserved funds over nine approved and refunded samples. The earlier short-grace variant passed all 51. Cases cover account ownership, signer, mint, deadline, authority, replay, double settlement, reinitialization and conserved payouts. |
| Live evidence | The read-only public check revalidated historical finalized payout and refund evidence including amounts and the original evidence digests. |

Production database privilege inspection, live Telegram and reviewer exercises, high-concurrency testing and a dedicated persistent fuzz campaign remain outside the evidence collected here. Checked-in tests use fixtures where named and do not represent production activity.
