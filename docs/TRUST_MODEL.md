# Rubric trust and settlement

Rubric runs an escrow application on Solana Devnet. Real Devnet transaction receipts show the program, state and test-USDC balance changes. The on-chain task stores a SHA-256 digest of the published verdict. Verification recomputes that digest and checks the finalized task account.

- The program enforces the creator and worker fields, canonical token accounts, task state, expiry and the configured verifier.
- Rubric collects CoinGecko observations and independently checks the input identity, timestamps and exact sealed numerical comparisons before its verifier signs.
- The AI reviewer and market auditor are distinct review roles in the application. The verifier that signs the Solana transaction is one trusted authority. The program does not require a reviewer quorum.
- An allowlisted human reviewer signs a task-specific decision. The signature binds the ruling, reviewer, task and issuance time. The app re-checks the sealed market inputs and consumes the authorization once. Receipts for these rulings include the human signature and independently checkable ruling hash. Live reviewer availability depends on the operator's authorized allowlist.
- The program upgrade authority and on-chain admin remain privileged. Admin-only controls include the bounty cap and pause switch. Keeping those keys isolated and adopting a multisig require owner decisions and a coordinated release.

Market Scout, WebSocket observations and Telegram have no authority to sign or settle tasks. The operator-signed refresh, approved clock identities and market watchlist signatures reach read-only Scout functionality. Financial settlement still requires the application and program checks above.

[Public Devnet payout](https://rubric-protocol-coingecko.vercel.app/task/cmxhqmwb1000008jynbf66egz) · [Public Devnet refund](https://rubric-protocol-coingecko.vercel.app/task/cmxhquef1000008lc9mgq5mkq) · [Review runbook](dispute-design.md) · [Security report](SECURITY_REPORT.md)
