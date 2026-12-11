# Rubric independent usability test

Allow 10–15 minutes. Start with the [wallet-free demo](https://rubric-protocol-coingecko.vercel.app/demo). The walkthrough uses historical Devnet receipts. Test funds and a wallet are unnecessary for the public tasks.

## Tasks

1. Find a recent Solana pool with at least $50,000 in reported reserve. Record elapsed time from opening the demo to finding a sourced observation. Open the CoinGecko link and identify which date and value are actually reported.
2. From the research view, prepare an unsigned alert for a 20% liquidity drop. Record elapsed time and identify the mint, threshold and target interval before clicking any signature control.
3. Explain what the coverage percentage in the risk card means. Name one missing input or data limitation.
4. Compare the Devnet payout and refund evidence. Explain why the missing-evidence replay leaves funds in escrow.
5. Find the latest scheduler dispatch and tell whether it completed a due job, processed zero jobs or was an operator action. Report any wording that made this hard.
6. Optional after task 2. If you have a test wallet with message signing, save the read-only rule, check its history and archive it. Verify the signature prompt matches your action. Never share a seed phrase or use Mainnet funds.

## Feedback to copy

| Field | Response |
| --- | --- |
| Tester code | |
| Role and device/browser | |
| Research completion time and blockers | |
| Unsigned rule completion time and blockers | |
| What the coverage indicator meant to you | |
| Why the example did or did not settle | |
| Scheduler event and evidence you found | |
| One confusing moment or broken control | |
| Optional screenshot with wallet details removed | |

Return this template to the owner or open a public [GitHub issue](https://github.com/AtharvDhiman/rubric-protocol-coingecko/issues/new). For a bug, include the route, steps, expected and actual behavior, and browser. Use the owner's private channel for sensitive findings. Obtain consent before quoting feedback.

## Tracker

| Tester code | Tasks completed | Research time | Draft time | Evidence understood | Reported issue | Resolution |
| --- | ---: | ---: | ---: | --- | --- | --- |
| | | | | | | |

The owner confirmed no independent testers are currently available. No independent feedback has been collected for this round. Staff checks and fixture tests are recorded separately in [the test report](TEST_REPORT.md).
