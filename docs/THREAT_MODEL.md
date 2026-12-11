# Rubric threat model

## Assets and boundaries

| Boundary | Assets and controls |
| --- | --- |
| Browser and wallet | A wallet approves its own Solana actions. Worker submissions, watchlist commands and reviewer decisions bind wallet signatures to defined inputs. Review and Scout commands use replay controls. Public task and evidence identifiers are deliberate. Private watchlists require wallet proof. |
| Vercel and Postgres | The application stores signed intents, actual runs, the settlement journal and public evidence. Process credentials are server-only. Postgres lease and conditional writes limit concurrent work. Market streaming has a separate least-privilege role. Runtime deployment secrets are sensitive and live role grants were not inspected. |
| Provider and AI | CoinGecko responses are checked for the requested identity, valid numeric shape and freshness. Fixed provider origins prevent user-controlled request routing. Token metadata and submissions are untrusted. AI market planning selects a fixed, validated read-only tool set. Unsigned drafts carry no spending permission. |
| Solana Devnet | PDA seeds, owners and token accounts are constrained in program instructions. The worker, creator and verifier each have scoped actions. Approval uses the canonical worker ATA. Rejection refunds the creator. Existing caps, authority and pause govern new escrow. |
| Release and fallback clocks | Independent clock credentials can start bounded Scout processing. They cannot sign verdicts. Vercel and GitHub timing remain visible and can be delayed. Repository and deployment administrators can alter releases and must safeguard account access. |

## Residual trust

A single verifier signs protocol verdicts. Human decisions can carry a separate cryptographic attestation, while the chain still accepts the configured verifier signature. Deterministic rules are enforced for sealed market clauses, including HOLD on unavailable evidence. A non-market free-text work judgement can still depend on a model and inherits its accuracy limitations. A compromised verifier or upgrade authority therefore remains a critical trust risk. Public-chain observers can see task intent and transactions. Program state checks and the signed settlement journal constrain ordering and duplicate payment.

The public verifier endpoint intentionally reports operational state and public on-chain balances. A global request bucket is shared, so it protects providers at the cost of possible temporary rejection for legitimate clients when capacity is depleted. Strict script nonces and production database permissions require separate assurance.

[Authority details](TRUST_MODEL.md) · [Security assessment](FINAL_SECURITY_AUDIT.md)
