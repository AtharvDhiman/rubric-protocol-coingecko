# Security and reliability review

| Area | Control and residual exposure |
| --- | --- |
| Secrets and SSRF | CoinGecko endpoints are server-side, fixed to the provider’s configured Pro or Demo HTTPS host, path-allowlisted and use bounded timeouts. Redirects are rejected. Wallet keys remain outside Postgres. |
| Request authorization | Watchlist commands bind wallet, origin, nonce, timestamp and the canonical payload digest. Nonces are unique in Postgres and signatures expire after two minutes. The public scout operator has read-only market authority. |
| Prompt injection and XSS | The assistant's model can propose an allowlisted read-only tool. Arguments are schema checked and token addresses must be present in the incoming request or a named preset. External metadata is rendered as text and is excluded from the intent router and settlement evidence prompt. |
| SQL injection and abuse | Prisma parameters protect database queries. Public research uses aggregate upstream application budgets, an hourly client budget, timeouts and bounded input parsing. Assistant requests have separate per-hour limits. Anonymous callers can still consume the public allocation. |
| Settlement | The poster must seal the rubric and fund its task account. The server checks sealed clause and submission hashes and existing chain state. Market numbers use decimal arithmetic, freshness and identity checks. The authenticated human review route applies the same market gate. |
| Races and reconciliation | Per-task leases limit duplicate work. The Solana program accepts one terminal state. Postgres records the signed transaction signature and verdict before broadcast. Recovery verifies finality, exact outcome and the canonical digest before publishing a receipt. |
| Privileged verifier | The configured verifier key and upgrade authority remain trusted. Emergency pause, cap and key rotation are existing on-chain/operational controls. See the [verifier runbook](verifier-runbook.md) and [contract review](security-review.md). |
| Data limitations | A valid CoinGecko response is a source observation. It does not establish manipulation resistance, beneficial ownership or calibrated risk. Reviewers can inspect exact inputs and timestamps. |

The Solana program remains authoritative for funds and terminal state. The recovery job checks pending attempts even if the verifier wallet is unhealthy. An unresolved signed attempt remains pending and blocks a new send. Historical records created before the journal may require manual reconciliation for lost metadata. This review is an engineering self-review. [Test results and dependency findings](TEST_REPORT.md)

## December 11 dependency review

The production dependency graph was audited from the lockfile. The baseline had 23 npm findings (6 high, 17 moderate, zero critical), including propagated package findings. Rubric scopes the Terser patch to Metro's compatible Terser 5 range. It leaves the Solana client and parsers on their tested major versions while these graph migrations remain open.

| Remaining package | Installed | Production reachability and remediation |
| --- | --- | --- |
| `@anchor-lang/borsh` | 1.1.2 | Settlement client encodes and decodes pinned Anchor accounts. Inherits web3.js v1. Replace in a coordinated Anchor-compatible SDK migration. |
| `@anchor-lang/core` | 1.1.2 | Runtime verifier and client IDL code. Inherits web3.js and TOML. Its TOML tooling has no public input route. npm's proposed 0.0.0 is not a functional upgrade. |
| `@solana-mobile/mobile-wallet-adapter-protocol-web3js` | 2.3.0 | Client wallet dependency. Inherits web3.js; requires a compatible mobile wallet stack upgrade. |
| `@solana-mobile/wallet-adapter-mobile` | 2.3.0 | Client wallet dependency. Inherits adapters and web3.js; upgrade together with the React connector. |
| `@solana/buffer-layout-utils` | 0.3.0 | SPL codec dependency used around fixed-width token layouts. Inherits bigint-buffer and web3.js. Test replacement fixed-width codecs and token account parity. |
| `@solana/spl-token` | 0.4.15 | Builds ATA/token instructions. Inherits the layout and web3.js paths. npm's 0.1.8 recommendation loses APIs Rubric uses. |
| `@solana/spl-token-group` | 0.0.7 | SPL transitive client. Group extension processing is outside Rubric's legacy SPL bounty lifecycle. Inherits web3.js. |
| `@solana/spl-token-metadata` | 0.1.6 | SPL transitive client. Rubric does not accept arbitrary token metadata into settlement. Inherits web3.js. |
| `@solana/wallet-adapter-base` | 0.9.27 | Wallet connection in the browser. Inherits web3.js; retain signature and wallet compatibility through a 2.x SDK migration. |
| `@solana/wallet-adapter-phantom` | 0.9.29 | Browser Phantom connector. Inherits base and web3.js; retest connect, signing, denial and reconnect with the migration. |
| `@solana/wallet-adapter-react` | 0.15.39 | Browser adapter context. Inherits mobile, standard and web3.js dependencies; migrate these together. |
| `@solana/wallet-adapter-solflare` | 0.6.33 | Browser Solflare connector. Inherits SDK, web3.js and UUID. Preserve adapter behavior when the upstream SDK updates. |
| `@solana/wallet-standard-wallet-adapter-base` | 1.1.5 | Browser adapter bridge. Inherits adapter-base; needs a compatible release of the bridge and wallet SDK. |
| `@solana/wallet-standard-wallet-adapter-react` | 1.1.6 | Browser adapter integration. Inherits both base packages; needs a coordinated update. |
| `@solana/web3.js` | 1.98.4 | Used by API, browser and verifier. Inherits Jayson. Rubric uses RPC clients against configured origins. The v2 boundary changes transport and transaction/account APIs. |
| `@solflare-wallet/sdk` | 1.4.2 | Browser connector SDK. Inherits UUID 9.0.1. A patched UUID major needs the adapter's supported update and browser validation. |
| `bigint-buffer` | 1.1.5 | Native conversion matters if loaded by a deployment. On Windows the observed binding fell back to JavaScript; Linux availability may differ. No newer release was available. Replace in SPL codec migration and verify required fixed-width decoding. [Advisory](https://github.com/advisories/GHSA-3gc7-fjrx-p6mg) |
| `image-size` | 1.2.1 | Metro tooling through the React Native peer graph. Next builds this web app, and Rubric has no public route to this parser. Patched at 2.0.3 or later. Metro expects the 1.x API, so update Metro or remove the mobile peer path after wallet regression tests. [First advisory](https://github.com/advisories/GHSA-5p2g-fcmc-qvqq) · [Second advisory](https://github.com/advisories/GHSA-w3rx-r6r6-pgpr) |
| `jayson` | 4.3.0 | web3 uses the RPC client path. Rubric exposes no Jayson server and uses configured RPC origins. Upgrade with upstream support for compatible patched UUID and streaming-parser versions. |
| `stream-json` | 1.9.1 | In Jayson. No Rubric route feeds unbounded user JSON to this parser. The combined fixed floor is 3.6.0. Major upgrade requires compatibility work. [Filtering advisory](https://github.com/advisories/GHSA-528h-pc64-c93x) · [JSONC advisory](https://github.com/advisories/GHSA-hqr4-qq8f-hg3x) · [Assembler advisory](https://github.com/advisories/GHSA-mjw6-4jj6-33hc) |
| `toml` | 3.0.0 | In Anchor tooling. User requests do not supply TOML. The combined fixed floor is 5.0.1. Replacing Anchor's pinned dependency requires merge and parser compatibility testing. [Recursion](https://github.com/advisories/GHSA-82x6-q7mm-w9cf) · [Key-path handling](https://github.com/advisories/GHSA-v5mp-jgw5-2x6j) · [Table arrays](https://github.com/advisories/GHSA-4qx8-w7c3-pj3p) · [Dotted keys](https://github.com/advisories/GHSA-9j65-hcg3-gc64) · [Integer parsing](https://github.com/advisories/GHSA-9qmh-m7c6-f92p) · [Prototype handling](https://github.com/advisories/GHSA-h895-cgqg-jf52) |
| `uuid` | 8.3.2 and 9.0.1 | In Jayson and Solflare. Rubric uses Node/Web Crypto random UUIDs directly, with no public caller-provided buffer path. Fixed in 11.1.1. Upgrade owning packages with client and connection checks. [Advisory](https://github.com/advisories/GHSA-w5hq-g745-h8pq) |

Terser 5.51.2 was present through Metro; 5.51.3 contains the advisory fix and this release selects 5.51.4. [Terser advisory](https://github.com/advisories/GHSA-6jpm-p5cq-9q44)

GitHub Scheduler JWTs are short-lived and tied to a specific immutable GitHub repository and owner ID, workflow path, branch, runner type and event. The operator's signed entitlement command returns only allowlisted CoinGecko metadata and a bounded WebSocket handshake result. These two capabilities cannot authorize or sign payouts. Database credentials and verifier keys remain deployment secrets. Administrative access and authority rotation still require the project owner.
## Competitive release dependency refresh

On 11 December the newer advisory feed reported 33 baseline package findings (8 high, 25 moderate, zero critical). Within the existing stack the release moved Vitest and its mocker to 4.1.12, Vite to 8.2.4, and brace expansion to 1.1.21 and 5.0.12 within their respective major ranges. The re-scan returned 29 package findings (6 high, 23 moderate, zero critical), including propagated dependencies. The two outstanding minimatch advisories apply through TypeScript ESLint. The graph currently resolves minimatch 10.2.6 in that path. The combined advisory floor in the registry is 11.0.8; moving across that major requires compatible tooling and a clean lint/build run. [Minimatch advisory 1](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [Minimatch advisory 2](https://github.com/advisories/GHSA-c859-jr93-m5j4)

The removed test/tooling findings included [Vitest mocker advisories](https://github.com/advisories/GHSA-qxg6-89mg-rqv8), [mock loader advisory](https://github.com/advisories/GHSA-xp26-3454-mjgp), [Vite high advisory](https://github.com/advisories/GHSA-587h-7wmj-h5pm) and [brace-expansion high advisory](https://github.com/advisories/GHSA-qhr7-859c-m2p7). The remaining deployed-package chains and compatible migration boundaries are tabulated above. No potentially incompatible Solana, wallet, TOML or Metro major replacement was forced.

Wallet commands and review requests reject oversized bodies before parsing the entire request. Human authorization is verified before reading a task and a one-time claim prevents replays. The public attestation verifies the signed decision and does not establish an on-chain quorum. The optional Telegram bot uses secret-header authentication, one-time linking, explicit confirmation and terminal handling for uncertain provider responses. The stream worker uses a restricted database role and does not share settlement tables or signing keys. [Trust boundaries](TRUST_MODEL.md)

A targeted credential-pattern scan reported no candidates in 851 text blobs reachable from the checked Git history, 28 generated client bundles or 18 unique production JavaScript bundles fetched during browser verification. It scanned recognizable provider, GitHub, Vercel and private-key formats without printing candidate values. It is a pattern scan with limited coverage.
