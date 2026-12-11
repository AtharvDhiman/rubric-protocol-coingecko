# Devnet liveness release

The owner approved the shared upgrade on 11 December 2026. Devnet finalized the matching SBPF v3 binary at slot 531906453. The program address, ProgramData address, upgrade authority and verifier configuration were retained. The Rust build uses the checked-in Cargo lock and platform-tools v1.57 with the short-grace feature disabled. The downloaded program bytes matched the tested SHA-256 digest 112f59853706ee77e30e8d34c95565b4156aa43f46e2463d488eebabda1c2352. [Finalized upgrade transaction](https://explorer.solana.com/tx/3sg3LmzQH6vraNUxkzMfj446VkjRxu3wW3K7orrw6bdvnSPNP2W2Y97tpbb3i1P3EYcLoUk1ZrDm1NUo2Cv9M4xf?cluster=devnet)

Devnet rejected the first build's SBPF v0 executable. Before retrying, a finalized dump confirmed the previous executable bytes were unchanged after the loader expanded ProgramData. The compatible v3 candidate passed 50 cases on an isolated Agave 4.4.1 validator, including nine bounded payout/refund amounts and a missing-worker-account refund. Two short-grace tests were intentionally skipped on the release build. The earlier short-grace build passed all 51 then-existing cases.

The repair accepts an existing canonical escrow token account on creation while retaining the task initialization requirement. A rejecting outcome can refund with no worker ATA. Approval still needs the canonical worker ATA. The deployed web release retains its idempotent recipient-creation path and signed settlement journal.

## Finalized lifecycle evidence

| Outcome | On-chain evidence | Public task |
| --- | --- | --- |
| Approval | Create/fund at slot 531906800, submit at 531906809 and finalize at 531906836. The worker received 0.98 test USDC and the fee account received 0.02. The verdict digest matched the public record. | [Payout receipt](https://rubric-protocol-coingecko.vercel.app/task/cmxiz8vjq000008jw12to7xkf) |
| Rejection and refund | Create/fund at 531906865, submit at 531906874 and finalize at 531906898. The poster received 1.00 test USDC and the worker received zero. The verdict digest matched the public record. | [Refund receipt](https://rubric-protocol-coingecko.vercel.app/task/cmxiz97xd000007l5wn45ffu5) |
| Missing-data HOLD | Create/fund at 531907216 and submit at 531907224 finalized. The app recorded an operational HOLD after CoinGecko evidence was unavailable. Devnet still reported a submitted task, no verdict and its escrow held the full 1.00 test USDC. | [Held task](https://rubric-protocol-coingecko.vercel.app/task/cmxizb118000107l5ieg548ge) |

The payout and refund used live WOJAK observations of 45,096.7859438978 USD in 24-hour trading volume against distinct sealed floors. Finalized RPC independently verified every recorded transaction, balance delta and public evidence digest. The earlier public receipts were rechecked after the upgrade. The web client uses the matching IDL in this follow-up and sends the optional worker account only on approval.

## Procedure for future approved upgrades

1. Record the shared Devnet program, current ProgramData slot, binary digest, authorized upgrade wallet, current verifier, limits and fee configuration. Check the current program is upgradeable and that there are no unresolved signed settlement attempts.
2. Build the production default SBF with the toolchain in `Anchor.toml`. Leave the short-grace feature disabled. Generate the proposed public IDL from this exact binary. Compare instruction discriminators, account ordering, layout fields, account sizes, errors and program IDs through source and local tests. The Task layout guard checks 239 bytes. No account-layout migration is proposed.
3. Rehearse the release on an isolated validator. Keep the existing web client until the upgraded program and IDL can be checked together. Specifically verify an old client's accountful reject still succeeds and that the new client's approval and rejection serialize the intended account list. Verify replay prevents creating a second on-chain task at the same PDA.
4. Coordinate a maintenance window with the owner. Retain the prior source, binary and IDL. The approved existing authority can upgrade the shared Devnet program, then publish the matching web IDL and client revision. Preserve verifier and admin keys, mint, caps, and existing escrow accounts.
5. Run Devnet-only proof tasks using bounded test USDC. Capture finalized create/fund/submit, approval, rejection and refund, data-unavailable HOLD, reconciliation and rederived evidence hash. Run a read-only check of earlier receipts before and after.
6. If the app has an incompatible IDL, restore the matching web revision while the operator reviews program recovery. Any binary rollback needs the existing owner authority and its own compatibility check. Preserve the settlement journal and transaction evidence.

[Historical proofs](FINAL_HACKATHON_AUDIT.md) · [Trust model](TRUST_MODEL.md)
