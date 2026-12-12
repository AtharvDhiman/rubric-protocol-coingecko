# Rubric judge demo video

The original English walkthrough plan runs 2 minutes 51 seconds. Its application footage was recorded in Chrome from the public Vercel app. The video uses English narration and captions. It identifies live provider observations, saved runs, scheduler status, the controlled HOLD replay and genuine historical Devnet transactions.

| Time | Screen action | Narration |
| --- | --- | --- |
| 0:00–0:15 | Hero and linked four-stage workflow | Small Solana tokens appear faster than teams can research them. Rubric turns CoinGecko market evidence into research, monitoring, and verifiable work on Solana. Follow the four stages here, from pool discovery to a signed Solana receipt. |
| 0:15–0:44 | Live CoinGecko discovery prompt and results | Ask Rubric finds newly launched Solana tokens above a reserve threshold. It validates the requested market filters, then calls its bounded CoinGecko research tools. Each result shows the observed pool and source. The public Scout also saves what it finds, so there is a record you can inspect when you come back. |
| 0:44–1:09 | Saved pool observations and explainable risk | Open a saved pool to see its reserve, trading, and input coverage. Rubric shows the individual factors behind each risk score. Unavailable inputs stay visible. A high volume may be noisy, and a pool’s reported reserve can be concentrated. These estimates help prioritize research. |
| 1:09–1:35 | Unsigned watchlist draft and real scheduler status | A monitoring request opens a rule draft with the exact Solana mint. The wallet signature authorizes saving the rule and its in-app alerts. The app is configured for signed GitHub clock dispatches. At recording time it was waiting for its first verified GitHub run. |
| 1:35–1:59 | Visual settlement branches and missing-evidence HOLD | The flowchart shows three outcomes. A poster seals an exact numeric rule, and Rubric checks the source, freshness, and comparison before signing. Here is a controlled replay with missing evidence. It returns HOLD and leaves the escrow untouched. |
| 1:59–2:31 | Historical Solana Devnet payout and refund | These are two historical, finalized transactions on Solana Devnet. In the first case, the observed volume cleared the one-thousand-dollar floor. The worker received zero point nine eight test U S D C. The second rule required one hundred million dollars. It failed, and the poster recovered one test U S D C. Open the task evidence or the Solana Explorer receipt to verify the result. |
| 2:31–2:51 | Architecture diagram, real evidence captures and return to the guided demo | CoinGecko supplies the market evidence. Postgres stores jobs and alerts. The configured verifier signs, and Solana anchors the reasoning hash. Open the guided demo to explore the flowchart and inspect the original evidence. |

The judge can follow the linked flow without a wallet. The clock panel shown in the recording reflects the evidence available at capture time. Keep private inbox contents, credentials and operator entitlement details outside the frame. Preserve the market-data attribution and Explorer links in the submission description. [Guided demo](https://rubric-protocol-coingecko.vercel.app/demo) · [Judge walkthrough](JUDGE_WALKTHROUGH.md)

## Updated cut

The published 2:04 cut supersedes the initial walkthrough plan. A 2:32 revision adds the following chapters after receipt verification. The new chapters use the same Mike Mills narration, subtitle styling and continuous music bed.

| Start | New evidence |
| --- | --- |
| 1:56 | The post-cutover Vercel Scout run completed one due job and persisted 17 snapshots. |
| 2:04 | A public wallet-signed HOLD receipt verifies the signer's attestation and the escrow still holds 1.00 test USDC. |
| 2:15 | The production diagram shows the separate Vercel runtime and GitHub migration roles. |
| 2:24 | The guided demo link and closing invitation return. |

[Published 2:04 cut](https://youtu.be/gz985vMGhL8) · [Live verification](PRODUCTION_CUTOVER_EVIDENCE.md) · [Submission requirements](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data)
