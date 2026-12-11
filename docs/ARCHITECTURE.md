# Architecture

```mermaid
flowchart LR
    GitHub["GitHub clock · signed OIDC"] --> Scout["Market Scout dispatcher"]
    Fallback["Vercel fallback · eight daily windows"] --> Scout
    Wallet["Wallet-signed rules"] --> Lease
    Scout --> Lease["Postgres lease and durable runs"]
    Scout --> CG["CoinGecko Onchain REST"]
    Scout --> RPC["Solana mainnet read-only mint RPC"]
    Scout --> Snap["Postgres observations and alerts"]
    Snap --> Board["Public agent dashboard"]
    Snap --> Inbox["Wallet-scoped inbox"]
    Prompt["Natural language research"] --> Tools["Validated read-only tools"]
    Tools --> CG
    Tools --> Snap
    Sealed["Wallet-funded task on Solana Devnet"] --> Gate["Validate sealed rubric and submitted hash"]
    Gate --> Decimal["Exact decimal policy and freshness"]
    CG --> Decimal
    Decimal --> Review["Independent rubric judge and market audit"]
    Review --> Sign["Verifier signs guarded decision"]
    Sign --> Journal["Postgres signed attempt record"]
    Journal --> Chain["Solana program terminal state"]
    Review --> Hold["Hold for missing or conflicting evidence"]
    Chain --> Receipt["Public proof and canonical evidence hash"]
```

The public scout and each wallet have separate configuration and run histories. Database uniqueness on agent and slot prevents duplicate work. An expiring lease protects overlapping workers. An interrupted run is reclaimable, and provider failures use bounded exponential backoff with jitter. The GitHub dispatcher requests a tick every 15 minutes. A Vercel static schedule dispatches every 30 minutes, with Vercel's provider execution ID and scheduled time recorded. Both reserve a slot for the public Scout when due. It checks six configurations per tick by default. The public Scout is due every two hours, and the Vercel Hobby fallback checks eight daily windows, each bounded to three due configurations. GitHub clock executions and workflow reruns carry different provenance. The queue also records retries that will become eligible on later ticks.

Risk uses weighted, versioned heuristics. Coverage is computed over configured factor weights. Unknown holder and authority inputs contribute no measured risk score or assurance. Below 40% coverage the result is unknown. Pool ranks use observed depth, volume and activity independent of the risk score.

The scout and natural-language tools read Solana data. Escrow settlement uses the existing program and verifier through a separate, sealed policy lifecycle. A unique pending attempt per task stores the hash, signature and block-height validity limit before RPC submission. The monitor can recover the original proof after a process interruption. The program stores the SHA-256 reasoning hash, and Postgres stores the complete verdict. The public evidence route recomputes the stored policy comparison and serves a downloadable report. The wallet inbox records evidence notices and acknowledgements independently for each signer.

## Decision and reconciliation

```mermaid
flowchart TD
    Task["Wallet funds a sealed policy"] --> Work["Worker submits evidence"]
    Work --> Inputs{"Identity, hashes and freshness valid?"}
    Inputs -->|Missing or stale| Hold["HOLD · escrow stays in place"]
    Inputs -->|Valid| Decision{"Exact thresholds and review gates"}
    Decision -->|Unresolved| Hold
    Decision -->|Approval| Sign["Verifier signs the authorized outcome"]
    Decision -->|Rejection| Sign
    Sign --> Journal["Journal signature and reasoning hash"]
    Journal --> Chain["Devnet pays worker or refunds poster"]
    Chain --> Proof["Read finalized state and match receipt hash"]
    Hold --> Retry["Retry or authorized human review"]
```

The signed monitoring workflow stores and alerts on market data. Settlement has a separate financial authority and requires a funded, sealed task.
## Competitive release boundaries

The public and private monitoring jobs retain their existing queue. Signed rule commands share each wallet's execution lease. A rule can be expired or archived while keeping observation and alert history. The GitHub and optional independent clock credentials can dispatch only Scout. A separately run WebSocket process writes market observations and a liveness record to scoped tables. The Telegram adapter reads authorized inbox records and persists delivery attempts. The fallback research provider is read-only; a missing required Pro settlement observation remains a HOLD. [Worker](MARKET_STREAM_WORKER.md) · [Telegram](TELEGRAM_NOTIFICATIONS.md) · [Authority model](TRUST_MODEL.md)
