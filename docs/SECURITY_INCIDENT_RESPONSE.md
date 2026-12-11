# Security incident response

## Triage and containment

1. Record the incident time, affected release SHA, routes, task IDs or Devnet signatures, reporter contact and observed scope. Restrict access to raw logs and redact secrets from tickets and alerts.
2. For a suspected leaked credential, revoke it with its provider and rotate the deployed secret. Review Git, build and runtime logs for exposure. Treat history as public until reviewed. Preserve hashes and relevant logs for investigation.
3. For a verifier or settlement incident, the owner can pause new escrow under the on-chain Limits account. This pause is scoped to funding. An authorized operator can disable automatic verdict dispatch while reconciling already-signed attempts. Do not retry transfers before checking the chain.
4. For provider manipulation or an outage, pause the affected research feed or put the market ruling on HOLD until a fresh sample meets the sealed policy. Keep original evidence and timestamps.
5. For abuse or data exposure, narrow the affected route or roll back to a known compatible web release. The authorized owner handles verifier rotation and any program rollback separately.

## Recover and verify

- Compare finalized accounts and signatures with the journal before reconciling database state. Preserve records for already-settled and existing escrow tasks.
- Run targeted regression tests, then the normal web, build and security gates. Recheck production on the exact release and Devnet account configuration.
- Record impact, recovery time and the evidence used to close the incident. Route unresolved critical or exploitable high findings through the release gate. Any exception needs explicit owner approval with scope and expiry.

[Threat model](THREAT_MODEL.md) · [Devnet release procedure](DEVNET_LIVENESS_RELEASE.md)
