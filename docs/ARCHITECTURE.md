# Architecture

```mermaid
flowchart LR
    Cron["Vercel daily Cron"] --> Scout["Market Scout"]
    Wallet["Wallet-signed commands"] --> Scout
    Scout --> Lease["Postgres lease and durable runs"]
    Scout --> CG["CoinGecko Onchain REST"]
    Scout --> RPC["Solana mainnet read-only mint RPC"]
    Scout --> Snap["Postgres observations and alerts"]
    Snap --> Board["Public agent dashboard"]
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

The public scout and each wallet have separate configuration and run histories. Database uniqueness on agent and slot prevents duplicate work. An expiring lease protects overlapping workers. An interrupted run is reclaimable, and provider failures use bounded exponential backoff with jitter. Each Hobby invocation processes at most three due configurations. The primary scheduler is once daily. Scheduled retry eligibility is distinct from invocation frequency.

Risk uses weighted, versioned heuristics. Coverage is computed over configured factor weights. Unknown holder and authority inputs contribute no measured risk score or assurance. Below 40% coverage the result is unknown. Pool ranks use observed depth, volume and activity independent of the risk score.

The scout and natural-language tools read Solana data. Escrow settlement uses the existing program and verifier through a separate, sealed policy lifecycle. A unique pending attempt per task stores the hash, signature and block-height validity limit before RPC submission. The monitor can recover the original proof after a process interruption. The program stores the SHA-256 reasoning hash, and Postgres stores the complete verdict. The public evidence route recomputes the stored policy comparison and serves a downloadable report. The wallet inbox records evidence notices and acknowledgements independently for each signer.
