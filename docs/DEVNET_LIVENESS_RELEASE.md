# Devnet liveness release

The tested repair is `2bb17fb` on the Long Tail branch. On an isolated Agave 3.1.10 validator, all 51 short-grace tests passed. The shared Devnet binary and its authorized accounts remain at their existing deployment pending owner approval.

The repair accepts an existing canonical escrow token account on creation while retaining the task initialization requirement. A rejecting outcome can refund with no worker ATA. Approval still needs the canonical worker ATA. The deployed web release retains its idempotent recipient-creation path and signed settlement journal.

## Coordinated release after approval

1. Record the shared Devnet program, current ProgramData slot, binary digest, authorized upgrade wallet, current verifier, limits and fee configuration. Check the current program is upgradeable and that there are no unresolved signed settlement attempts.
2. Build the production default SBF with the toolchain in `Anchor.toml`. Leave the short-grace feature disabled. Generate the proposed public IDL from this exact binary. Compare instruction discriminators, account ordering, layout fields, account sizes, errors and program IDs through source and local tests. The Task layout guard checks 239 bytes. No account-layout migration is proposed.
3. Rehearse the release on an isolated validator. Keep the existing web client until the upgraded program and IDL can be checked together. Specifically verify an old client's accountful reject still succeeds and that the new client's approval and rejection serialize the intended account list. Verify replay prevents creating a second on-chain task at the same PDA.
4. Coordinate a maintenance window with the owner. Retain the prior source, binary and IDL. The approved existing authority can upgrade the shared Devnet program, then publish the matching web IDL and client revision. Preserve verifier and admin keys, mint, caps, and existing escrow accounts.
5. Run Devnet-only proof tasks using bounded test USDC. Capture finalized create/fund/submit, approval, rejection and refund, data-unavailable HOLD, reconciliation and rederived evidence hash. Run a read-only check of earlier receipts before and after.
6. If the app has an incompatible IDL, restore the matching web revision while the operator reviews program recovery. Any binary rollback needs the existing owner authority and its own compatibility check. Preserve the settlement journal and transaction evidence.

[Historical proofs](FINAL_HACKATHON_AUDIT.md) · [Trust model](TRUST_MODEL.md)
