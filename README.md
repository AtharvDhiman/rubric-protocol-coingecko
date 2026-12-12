# Rubric

**Long Tail AI Agents entry** · [Open the guided demo](https://rubric-protocol-coingecko.vercel.app/demo) · [How to reproduce a CoinGecko-backed verdict](#how-to-request-a-market-backed-ruling)

**Pay on proof, not on trust.**

Rubric is an escrow protocol on Solana with sealed acceptance criteria and
public verdict evidence. An authorized verifier signs rulings. CoinGecko market
clauses also require a deterministic comparison against fresh source data.

A poster writes the acceptance criteria as numbered clauses, funds a USDC bounty,
and seals it. The clause hash and the money lock into a program-derived address in
the same transaction. From that moment the criteria are fixed — a PDA has no
private key, so nobody can rewrite them afterwards. Not the poster, not the worker,
not us.

A worker submits. The judge evaluates the sealed clauses and submission, with
source evidence for market policies. On approval the program releases the escrow to
the worker minus a 2% fee. On rejection it refunds the poster in full. Either way
the reasoning is public and its hash is on-chain.

---

## Status

| Part | State |
| --- | --- |
| Anchor program (5 core instructions + admin controls: verifier rotation, fee destination, bounty cap, pause) | **Compiles clean** on Anchor 1.1.2 — no warnings |
| Anchor integration | **50 passed, two short-grace-only skips** against the exact deployed Devnet release binary on isolated Agave 4.4.1. The earlier short-grace suite passed 51 then-existing cases. [Release checks](docs/DEVNET_LIVENESS_RELEASE.md) |
| Judge (`web/lib/verifier.ts`) | Live Devnet payouts and refunds are independently verifiable. The standard web suite skips seven credential-dependent judge cases. |
| Canonical hashing | Working. 25 tests pass, including a pinned golden digest |
| API routes + Prisma schema | Written; compile and typecheck clean |
| Frontend | Guided demo, token research, Market Scout, policy replay and escrow workflows. |
| Devnet deploy | **Live** at `F2Uo5JUfGQtho8s9ZbwcpWBd8iJ4XvBqamUaqdjcrRxz`, config initialized |
| Verifier operations | The daily background monitor checks verifier health and retries eligible submissions. [Stats](https://rubric-protocol-coingecko.vercel.app/stats) shows the latest run. See the [verifier runbook](docs/verifier-runbook.md) for manual recovery and key rotation. |
| Judge resilience (backoff, opt-in fallback model, outages recorded as "not a ruling") and human review of held tasks | Built and tested; review is **off unless `REVIEWER_ADDRESSES` is set**. See [docs/dispute-design.md](docs/dispute-design.md). An authorized wallet signed a production HOLD. [Verified receipt](https://rubric-protocol-coingecko.vercel.app/task/cmxizb118000107l5ieg548ge) |
| Traction figures computed from the chain (a read-only script, a `/stats` page and `/api/stats`), and a launch plan | Built and tested, and seen only on devnet, where the page is headed **TEST NETWORK — NOT TRACTION**. The figures are activity, not demand, and the team's own wallets are set aside only if declared in `TEAM_WALLETS`. See [docs/launch-plan.md](docs/launch-plan.md) |

**Verified by running it:**

- `anchor build` — clean, zero warnings, on anchor-cli 1.1.2 / Solana 3.1.10 / Rust 1.89.0
- The October baseline `anchor test --validator legacy` recorded **49 passing, 2 pending** against
  `solana-test-validator`; the 2 pending run under `npm run test:grace`, which builds
  the test-only `short-grace` feature. Plain `anchor test` does not work on
  anchor-cli 1.x: it defaults to surfpool, which is not installed.
- Current Long Tail web CI on `2c1116e` passed **1,075 tests in 65 files**, with seven opt-in cases skipped. Prisma validation, ESLint, TypeScript, the production build and the security gate passed. Production uses separate PostgreSQL runtime and migration roles. [Web CI](https://github.com/AtharvDhiman/rubric-protocol-coingecko/actions/runs/48839891243) · [Production evidence](docs/PRODUCTION_CUTOVER_EVIDENCE.md) The [submission-readiness audit](docs/SUBMISSION_READINESS_AUDIT.md) records an independent audit pass.
- `.next/static` contains no reference to `VERIFIER_SECRET_KEY` or `ANTHROPIC_API_KEY`

All four screens render against a real Postgres, and the Task PDA shown on
`/task/[id]` was checked against an independent derivation — the TypeScript and
the Rust seeds agree.

The judge's live tests are opt-in because they consume API quota, not because
they cost money — the default provider is Gemini's free tier. Run them with:

```bash
RUN_JUDGE_TESTS=1 npx vitest run lib/verifier.test.ts
```

All 19 passed on `gemini-3.1-flash-lite`. Be precise about what that covers: 12
of the 19 are offline guard tests that never touch the network, and 7 call the
real API — 3 prompt-injection fixtures plus 4 that check the judge approves
compliant work, rejects non-compliant work, refuses an empty submission, and
does not invent criteria no clause covers. That run used flash-lite rather than the default
`gemini-2.5-flash` only because the default's free quota was exhausted at the
time; the prompt, the schema and every guard are provider-independent, and a
weaker model clearing the adversarial cases is the stronger result. Re-run it on
the default once quota resets to confirm — quota exhaustion is reported as a
skip, not a failure, so a green run with skips means "rate limited", not "passed".

Checked against live devnet: the config PDA is initialized (admin, 2% fee,
Circle's devnet USDC as the bounty mint), and the keypair in `VERIFIER_SECRET_KEY`
resolves to the same pubkey as the on-chain `config.verifier_authority` — so this
server is the only account whose verdicts the program will accept.

**The round trip is now verified**, against a local validator:

```bash
npx dotenv-cli -e .env.e2e -- npx tsx scripts/e2e-flow.mjs
```

It drives the real API routes over HTTP against a real deployed program, standing
in for the browser wallet with a keypair, and checks token balances on-chain at
every step. What it proved, in one run:

| Step | Result |
| --- | --- |
| Seal a funded rubric | 5 USDC left the poster, escrow ATA holds 5 |
| Submit with no signature | rejected, 401 |
| Submit signed by the wrong wallet | rejected, 401 |
| Submit signed correctly | accepted; server and client hashes agree; chain says `Submitted` |
| Judge rules | `approved` → `SETTLED` |
| Payout | worker received **4.90 USDC** — the bounty less the 2% fee — and the escrow account was closed |
| `reclaim_expired` on an expired task | poster got the **full 2 USDC** back, no fee on a refund, escrow closed |

This was blocked for a long time on devnet USDC, which needs Circle's faucet. A
local validator with a mint we control removes that dependency, and the program,
the routes and the judge are all the real ones.

**The browser wallet path is verified too**, in a real browser against the same
local validator. Driving a real Phantom install in an automated test is not an
option — it needs a password to unlock, and a test should not be typing passwords
into a wallet — so `scripts/mock-wallet.js` implements the surface
`PhantomWalletAdapter` actually calls. The app's wallet-adapter code runs
unmodified and detects it exactly as it detects an extension. What that exercised,
clicking through the real UI:

| Step | Result |
| --- | --- |
| Wallet detection | picker shows **Phantom DETECTED**, Solflare NOT INSTALLED |
| Connect | chip shows the connected address |
| **Declined signature** | "SIGNATURE DECLINED — Nothing was sent and nothing was charged", and **zero** transactions signed |
| `signMessage` prompt | signed the real worker-auth message, "This signs your work onto a task. It does not move any funds." |
| Transaction | signed, broadcast, confirmed; task became `SUBMITTED` |
| Judge and payout | `SETTLED`, and **5.88 USDC** — a 6.00 bounty less the 2% fee — arrived in the browser wallet |

### And then it ran for real

Everything above used a local validator and a mock wallet. The same sequence has
now run on **devnet, through the deployed site, signed by a real Phantom
extension** — which was the last untested thing in the project.

A poster sealed *"Label 200 warehouse shelf photos"* with a 1 USDC bounty. A
worker on a different wallet submitted through https://rubric-protocol.vercel.app,
approving the worker-auth message and the transaction in Phantom. The deployed
judge ruled on all three sealed clauses and cited the submission for each one:

| Clause | Ruling | What the judge cited |
| --- | --- | --- |
| Every barcode legible and in focus | PASS | *"Every barcode was checked at full resolution…"* |
| Blurred images excluded, not guessed at | PASS | *"9 frames were too blurred to read — those are excluded…"* |
| Exactly one label per image | PASS | *"verified with a uniqueness check on image_id"* |

Approved at confidence 95. **0.98 USDC** — the bounty less the 2% protocol fee —
left the escrow PDA and arrived in the worker's wallet.

Two transactions, seven seconds apart: `VM3AMpJg…` was `submit_work`, `3uHXGToS…`
was the verifier settling. Both are on devnet and open in Explorer.

**What is still unverified:** a Solflare build. Only Phantom has been exercised
by a real extension.

### One operational fact that is not obvious

**The verifier wallet needs its own SOL**, separately from any user's. It signs
`submit_verdict`, and a transaction costs a fee whoever sends it.

This is worth stating plainly because of how it fails. When that wallet empties,
the judge keeps working and keeps ruling correctly — every task simply comes back
`HELD` with "the settlement transaction did not land". It reads as a broken AI,
and it is an empty wallet. It cost a debugging cycle to find the first time, and
nothing in the interface will tell you.

Fees are ~0.000005 SOL, so a small balance lasts a very long time — but it is not
infinite, and there is no alarm.

## Long Tail hackathon feature: CoinGecko-backed market rulings

Open the [guided demo](https://rubric-protocol-coingecko.vercel.app/demo), [Market Scout](https://rubric-protocol-coingecko.vercel.app/agents) or [historical policy replay](https://rubric-protocol-coingecko.vercel.app/replay). The scout discovers new and trending Solana pools, monitors signed watchlists and persists explainable risk observations. The escrow verifier checks market thresholds with exact decimal arithmetic before it can sign a settlement. See the [submission brief](docs/HACKATHON_SUBMISSION.md), [architecture](docs/ARCHITECTURE.md), [CoinGecko integration](docs/COINGECKO_INTEGRATION.md), [judge walkthrough](docs/JUDGE_WALKTHROUGH.md) and [verification report](docs/TEST_REPORT.md).

**Before the hackathon.** The October baseline already provided generic Devnet escrow, sealed rubrics, submissions and verifier-controlled payout or refund. [October baseline](https://github.com/AtharvDhiman/rubric-protocol-coingecko/tree/dbe6d188a6ff347551bbe4af91fac94401696069)

**Built from 1 December for Long Tail.** The separate feature is the CoinGecko Market Scout and its integration with sealed market policies. It discovers pools, monitors watchlists on a schedule, archives attributable market snapshots and supplies evidence for exact threshold checks in Devnet rulings. The first implementation commit is dated 9 December 2026, 15:56 IST. [First market feature commit](https://github.com/AtharvDhiman/rubric-protocol-coingecko/commit/67094f460ee7efa16c8e92d3730ff3fdd08fd598) · [Changes since the October baseline](https://github.com/AtharvDhiman/rubric-protocol-coingecko/compare/dbe6d188a6ff347551bbe4af91fac94401696069...main)

**Judge video.** `Rubric-Protocol-Cinematic-Master-Final-Clean-Sync.mp4` runs **2 minutes 55 seconds**. The approved cut is available locally and its YouTube link is pending owner authorization. [Submission package](docs/HACKATHON_SUBMISSION.md) · [Video chapters](docs/DEMO_VIDEO_SCRIPT.md)

**December 12 production recheck.** The Vercel-scheduled `cmxjuugzk000008jsl20vjm9i` completed one due job at 08:58 IST on the separated runtime role. Judge the actual outputs through the public records. [Scheduler history](https://rubric-protocol-coingecko.vercel.app/agents#scheduler-provenance) · [Finalized payout](https://rubric-protocol-coingecko.vercel.app/task/cmxiz8vjq000008jw12to7xkf) · [Finalized refund](https://rubric-protocol-coingecko.vercel.app/task/cmxiz97xd000007l5wn45ffu5) · [Signed human HOLD](https://rubric-protocol-coingecko.vercel.app/task/cmxizb118000107l5ieg548ge)

### How to request a market-backed ruling

Seal one exact numeric comparison per market clause.

`COINGECKO_TOKEN:8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump POLICY_V1 volume24hUsd >= 10000 USD`

Supported fields are `volume24hUsd`, `priceUsd`, `marketCapUsd`, `fdvUsd` and `liquidityUsd`. Operators are `>=`, `>`, `<=`, `<` and `=`. Open **Try a long-tail token vs SOL**, select a token, and click **Draft market-backed task** to prefill an editable condition. Seal with a Devnet wallet, then submit as the worker. Verification re-fetches the CoinGecko observation when it evaluates the sealed policy.

Open the decided task and find **Deterministic policy evidence**. Inspect the comparison, source, freshness and hash. **Verify evidence hash** compares the canonical published verdict with the finalized Solana account’s `reasoning_hash`. **Download evidence JSON** saves the full off-chain receipt. Follow the transaction link to Solana Explorer.

If CoinGecko cannot return the requested snapshot, the attempt stops before calling the judge. The task is held for retry and escrow stays in place. Generic Rubric tasks continue through the existing flow without any CoinGecko call.

### Live token research

Start with the [wallet-free judge demo](https://rubric-protocol-coingecko.vercel.app/demo). Monitor a mint with one of eight signed templates and inspect the source evidence, saved threshold, expiry, and alert history. The [scheduler panel](https://rubric-protocol-coingecko.vercel.app/agents#scheduler-provenance) records a genuine completed Vercel fallback job. GitHub clock evidence is pending.

![Live CoinGecko research showing risk indicators and measured coverage](docs/screenshots/long-tail-risk-intelligence.jpg)

![Production Scout scheduler history with a successful Vercel fallback job](docs/screenshots/long-tail-clock-proof.jpg)

![Wallet-free guided demo on mobile](docs/screenshots/long-tail-guided-demo-dec11.jpg)

### Verified Long Tail settlement

On 10 Dec 2026, two team-run Devnet tasks checked the same long-tail WOJAK mint against different sealed volume floors. CoinGecko reported $14,202.78 in 24-hour volume at verification. Both published verdicts, including their CoinGecko snapshots, matched the reasoning hashes stored by the Solana program.

| Sealed floor | Agent outcome | Test USDC movement | Evidence |
| --- | --- | --- | --- |
| $10,000 | Approved | Worker received 0.98 from a 1.00 bounty | [Task receipt](https://rubric-protocol-coingecko.vercel.app/task/cmxh4qfg7000008ie0jct1bdj) · [Devnet transaction](https://explorer.solana.com/tx/3foK8cZfZjneri7WBHdXceQyhULp7Vb6ejScen1DPvgaFZVhdhdZvR73u3eySrUuxbSXvUASr1s6J8k2Yoi1qbcs?cluster=devnet) |
| $20,000 | Rejected | Poster received the full 1.00 refund | [Task receipt](https://rubric-protocol-coingecko.vercel.app/task/cmxh4r2c7000108ieb4qv8n1c) · [Devnet transaction](https://explorer.solana.com/tx/roZjGWVbwGWAc3veBvuyeXqtZa7AetT8jU7G6bpHmCCe9TS8kAcp6Sju4KBHT3rGVZ2iuz4GvThNdR4BufcC96Q?cluster=devnet) |

The Version 1 follow-up used a $1,000 and a $100 million WOJAK volume floor. The first run paid the worker 0.98 test USDC and the second returned 1.00 test USDC to the poster. Both hashes matched the finalized Solana task accounts. [Version 1 payout](https://rubric-protocol-coingecko.vercel.app/task/cmxhqmwb1000008jynbf66egz) · [Version 1 refund](https://rubric-protocol-coingecko.vercel.app/task/cmxhquef1000008lc9mgq5mkq)

![Two agent reviews and exact decimal policy evidence for a finalized Devnet payout](docs/screenshots/long-tail-deterministic-proof.jpg)

To reproduce a case from `web/`, set `APP_URL` to the hackathon deployment, `MARKET_MINT` to `8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump`, and `MARKET_VOLUME_FLOOR_USD` to a whole dollar threshold. Set `SIGNER_KEYPAIR_PATH` and `WORKER_KEYPAIR_PATH` to your own separate funded Devnet wallets. Run `npx tsx scripts/prove-deployment.mjs`. The script seals one 1 USDC test bounty and checks the live verdict, worker balance, and on-chain reasoning hash.

Configure `COINGECKO_API_KEY` in `web/.env.local` and in the deployment host's server-side environment. Never expose it as a `NEXT_PUBLIC_*` variable or commit a real key. Use the key-free [environment template](web/.env.example) with [local setup](#running-it-locally).

New CoinGecko-backed tasks use an independent rubric judge and market evidence auditor. Both read the same snapshot and sealed rubric. Automatic settlement requires both to agree on the outcome and every clause. The task receipt publishes both reviews and binds them to the on-chain reasoning hash. Disagreement or an inconclusive review holds escrow for an authorized human review.

### What is new for this hackathon

Token reports now include completed daily USD closes from the last 30 days and the combined supply share of up to ten top addresses returned by CoinGecko. Both signals include source links and are included in the evidence JSON. The holder report describes addresses, which can include custodians and pools.

Use **Try a long-tail token vs SOL** in `/research` to pull two live reports. Screening combines CoinGecko 24h market volume and reported reserves with a finalized Solana mainnet read of mint and freeze authority. Each rule links to the relevant source, and an unavailable read is marked unverified. The downloadable evidence JSON contains the observed values, rules, thresholds, sources and timestamps. Hash the decoded `payload` string as UTF-8 and compare it with `sha256` to check file integrity. This is an export checksum and does not attest to the source data on-chain. The independent escrow workflow still requires a wallet to seal a draft.

Token Research at `/research` compares up to five Solana mints using CoinGecko's Onchain API. It includes a custom reserve threshold, per-pool sources, browser-saved watchlists with on-demand refresh, and a copyable report. From a token result, open an editable market-backed escrow draft with the selected mint and evidence clause prefilled.

**Built for Long Tail, 9–11 December 2026.** The existing Rubric escrow gained a separate CoinGecko research and monitoring agent, attributable market evidence, signed watchlists, an inbox and deterministic policy checks for escrow. See the submission brief for the exact eligible commits. The guided demo includes a linked pipeline, a decision flowchart and real evidence captures. [Eligibility and commits](docs/HACKATHON_SUBMISSION.md) · [Competitive re-audit](docs/ULTIMATE_HACKATHON_AUDIT.md) · [Onchain token data](https://docs.coingecko.com/reference/token-data-contract-address)

### How CoinGecko API is used

Token snapshots supply prices, market cap, trading volume and pool reserves. The token OHLCV endpoint supplies daily closes, and the top holders endpoint supplies the reported shares of supply. Source links appear in each report. CoinGecko credentials are read on the server. Reports identify fresh and cached REST observations. Source-linked risk evidence covers price dispersion, measured reserve concentration, volume, and repeated trade sizes. [CoinGecko integration](docs/COINGECKO_INTEGRATION.md)

### How Solana is used

The research view reads mint and freeze authorities from finalized Solana mainnet accounts. Market-backed tasks can use those token mints in Rubric criteria, and Solana Devnet handles escrow for signed tasks.

## Using it

Live at **https://rubric-protocol-coingecko.vercel.app**. The [Token Research demo](https://rubric-protocol-coingecko.vercel.app/research) does not require a wallet. Escrow runs on Solana **devnet**, so
everything it moves is test money — but the program, the escrow and the judge are
all real.

**Before anything else**, in Phantom: Settings → Developer Settings → Testnet
Mode → **Solana Devnet**. Nothing works otherwise, and the failure is confusing
rather than obvious — a devnet address looks identical to a mainnet one, so the
wallet shows a zero balance and no warning at all.

Then fund the wallet:

- **devnet SOL** from https://faucet.solana.com — a fraction of a SOL is plenty;
  it pays transaction fees and account rent
- **devnet USDC** from https://faucet.circle.com (Solana Devnet) — only if you
  intend to post work. A worker needs no USDC.

### If you are posting work

1. **Create** → write the acceptance criteria as numbered clauses. Be specific.
   The judge rules on exactly these words and nothing else, so a vague clause is
   a vague ruling — and you cannot fix it afterwards.
2. Set a bounty and a work window, then **Seal**. The confirmation shows the
   exact canonical text and its SHA-256 before you sign; check it, because this
   is the last moment anything can change.
3. Approve in your wallet. The clause hash and the money are now committed
   on-chain. **Neither you nor the protocol can edit the criteria after this** —
   that is the entire point of the thing.
4. When a worker submits, the judge rules automatically and the escrow settles
   itself. You do not approve the payment; the sealed clauses already did.
5. If nobody submits and the window closes, **Reclaim escrow** returns your
   bounty in full, with no fee on a refund.

### If you are doing the work

1. Open a task from **the docket** and read the sealed clauses. That is the whole
   contract — there is no other spec, and nothing hidden.
2. Deliver against them and paste your work into the submission box. The judge
   cannot open files or follow links, so what you write is what it rules on:
   specific counts, named methods and honest caveats are evidence, and a bare
   "done, all good" is not.
3. **Submit work.** Your wallet prompts twice: first a message signature proving
   the submission is yours (it moves nothing), then the transaction that commits
   its hash on-chain.
4. The verdict usually lands within seconds, clause by clause with the reasoning
   quoted. If every clause passes, the escrow releases to you immediately, less
   the 2% protocol fee.
5. If it is rejected, the reasoning is public and cites the specific clause that
   failed. If the judge is not confident enough, the task is **held** and no
   money moves in either direction until a human looks at it.

### A warning your wallet will show

Phantom flags the site as a possible risk. That is a **domain reputation** check,
not an analysis of the transaction: the domain is new and `*.vercel.app` is
heavily abused for phishing, so anything new in that namespace is treated with
suspicion. Before approving anyway, check the simulated balance change — a
submission should move nothing but a fraction of a cent in SOL.

### The program keypair

`target/deploy/rubric-keypair.json` is what lets you **deploy**
`F2Uo5JUfGQtho8s9ZbwcpWBd8iJ4XvBqamUaqdjcrRxz` the first time on a cluster. It is
gitignored because until that deploy, whoever holds it could deploy different code
at this address first.

**Once deployed it authorises nothing, and losing it does not stop upgrades.** An
earlier version of this section said it did. That was wrong, and it was tested:
on a local validator I deployed with the keypair, deleted it, and upgraded the
program using only its public address and the upgrade authority; an upgrade by any
other key was refused. Upgrades are authorised by the program's **upgrade
authority** — that is the key (or multisig) that must never be lost or leaked,
because whoever holds it can replace the program and take every escrow.

The keypair is still needed to deploy the *same address* to a **new** cluster, so
reusing this devnet id on mainnet would mean keeping a development key. For
mainnet, generate a fresh program keypair on the deploy machine instead
([docs/mainnet-checklist.md](docs/mainnet-checklist.md), Phase 1).

---

## Architecture

### What lives on-chain, and why

The chain holds only what has to be tamper-proof:

| Account | Holds |
| --- | --- |
| `Config` (singleton PDA, seeds `[b"config"]`) | admin, verifier authority, bounty mint, fee bps, fee destination |
| `Limits` (singleton PDA, seeds `[b"limits"]`) | the bounty cap and a pause switch, both set by the admin. `create_task` **requires** it. Pausing stops new deposits only — it can never trap money already in escrow |
| `Task` (PDA, seeds `[b"task", creator, task_id]`) | creator, worker, mint, **rubric hash**, submission hash, bounty, deadline, state, verdict |
| Escrow | an associated token account whose **authority is the Task PDA** |

The escrow ATA is derived from the Task PDA by an Anchor constraint. It is never
accepted as an account passed in by the client. That single constraint is what
stops an attacker offering their own token account as "the escrow" and having the
bounty deposited into their wallet.

`Settled` and `Refunded` are terminal. Every instruction requires an explicit prior
state and none accepts a terminal one, so escrow cannot leave a task twice.

A task can also leave `Submitted` without a verdict, but only after the deadline
plus a seven-day grace period. That door exists because anyone may call
`submit_work`, so anyone can push every open task into `Submitted`; without it, a
griefer plus a lost verifier key would freeze every escrow in the protocol
permanently. A verdict takes seconds, so in normal operation it never fires.

### What lives off-chain

Postgres holds the things the chain deliberately does not: the clause prose behind
`rubric_hash`, the submission text behind `submission_hash`, and the verdict
reasoning behind `reasoning_hash`.

**The database is a cache and a content store, never a source of truth about
money.** If it disagrees with the chain, the chain is right. The confirm and verify
routes both re-read the chain before advancing any row, and the verify route
refuses to judge a task whose stored clauses do not hash to what was sealed.

### The flow

```
poster                     server                       chain
  |                          |                            |
  |-- POST /api/tasks ------>| canonicalize + hash        |
  |<-- { taskId, hash } -----| store row as PENDING       |
  |                          |                            |
  |-- create_task (signed by the poster's own wallet) --->| Task PDA + escrow
  |-- POST /confirm -------->| re-read chain, compare hash|
  |                          | mark OPEN                  |
worker                       |                            |
  |-- POST /[id]/submit ---->| store content, return hash |
  |-- submit_work (signed by the worker's own wallet) --->| state = Submitted
  |-- POST /confirm -------->| re-read chain, mark SUBMITTED
                             |                            |
                             |-- runVerdict()             |
                             |-- submit_verdict --------->| pays or refunds
```

The server signs exactly one instruction: `submit_verdict`. Posters and workers
sign their own transactions — the signature is what binds the payout address to
the worker, so the server must not do it for them.

---

## Repo layout

```
programs/rubric/src/
  lib.rs                    program entry, one function per instruction
  state.rs                  Config, Limits, Task, TaskState, VerdictRecord
  errors.rs                 every failure mode, named
  constants.rs              seeds, fee ceiling, hard bounty ceiling, work-window cap
  instructions/             one file per instruction
tests/rubric.ts             51 integration tests
web/
  lib/verifier.ts           the judge
  lib/hash.ts               canonical rubric hashing — load-bearing
  lib/server/               server-only: verifier keypair, Anchor client
  app/api/                  API routes
  app/(app)/                docket, create, task/[id], my-work, stats, review
  scripts/traction-report.ts  traction figures from the chain; signs nothing
  components/               design-system components
  DESIGN.md                 the authority for all UI
```

---

## Running it locally

### 1. Toolchain (Windows → WSL2)

Anchor has **no supported native-Windows build**. Both Anchor's and Solana's docs
say to use WSL2:

> "To develop Solana programs on Windows you **must** use Windows Subsystem for
> Linux (WSL)." — solana.com/docs/intro/installation

In PowerShell **as Administrator**, then reboot:

```powershell
wsl --install
```

Then, inside the Ubuntu terminal:

```bash
sudo apt-get update
sudo apt-get install -y build-essential pkg-config libudev-dev llvm libclang-dev protobuf-compiler libssl-dev

curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
. "$HOME/.cargo/env"
rustup toolchain install 1.89.0
```

Install the **pinned** Solana CLI. Do not use the `stable` URL — that currently
resolves to the Agave 4.x line, which Anchor 1.1.2 is not tested against:

```bash
sh -c "$(curl -sSfL https://release.anza.xyz/v3.1.10/install)"
```

Install Anchor via avm. **Check the org in this URL against
[anchor-lang.com/docs/installation](https://www.anchor-lang.com/docs/installation)
before running it** — the repo moved from `coral-xyz` and `cargo install --git` is
a supply-chain surface:

```bash
cargo install --git https://github.com/otter-sec/anchor avm --force --locked
avm install 1.1.2
avm use 1.1.2
anchor --version    # expect: anchor-cli 1.1.2
```

Node must be installed *inside* WSL; the Windows-side Node does not count:

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/master/install.sh | bash
nvm install 22
```

**Move the repo into the WSL filesystem** (`~/rubric`), not `/mnt/d/Rubric`.
Building on `/mnt/` is an order of magnitude slower, and `inotify` does not fire
for edits made by Windows applications to files under `/mnt/`, so **Next.js hot
reload will silently not work**.

### 2. Program

```bash
anchor build
anchor keys sync    # rewrites declare_id! and Anchor.toml with the real program id
anchor build        # again, so the id is baked in
anchor test --validator legacy   # the integration suite, on solana-test-validator
```

`Anchor.toml` must contain `[test]` with `upgradeable = true` (it does). The test
validator deploys the program immutable otherwise, and `initialize_config` — which
only accepts the program's upgrade authority — then refuses every caller, so the
suite dies in `before all` with `NotAdmin`.

The grace-period tests (`reclaim_expired` out of `Submitted`) need a **test-only**
build with a 6-second grace instead of 7 days:

```bash
npm run test:grace   # anchor build -- --features short-grace, then the suite
```

Never deploy a binary built with `short-grace`. It would let a poster reclaim a
bounty seconds after the deadline from work the verifier had not yet ruled on.

### 3. A database for local development

If you have no Postgres to hand, run one inside WSL. Use a port other than 5432
so it cannot collide with anything already on the host:

```bash
sudo apt-get install -y postgresql
sudo sed -i "s/^port = .*/port = 5433/" /etc/postgresql/*/main/postgresql.conf
sudo pg_ctlcluster 18 main restart
sudo -u postgres psql -p 5433 -c "CREATE ROLE rubric LOGIN PASSWORD 'rubric_local_dev';"
sudo -u postgres psql -p 5433 -c "CREATE DATABASE rubric_dev OWNER rubric;"
```

Two things that will otherwise cost you an afternoon:

- **WSL2 shuts an idle VM down, and takes Postgres with it.** The app then says
  "the record store is unavailable" with nothing apparently wrong, and the next
  command you run silently restarts the VM so it looks fine again. Keep a
  process alive inside the distro, or set `vmIdleTimeout` in `.wslconfig`.
- **Run the Prisma CLI inside WSL, not from Windows.** Prisma 7 splits in two:
  the client uses the `pg` driver adapter and reaches a WSL database from
  Windows without trouble, but the CLI uses a Rust engine that cannot, and fails
  with `P1001: Can't reach database server` at every address you try. So
  `db push` and `db:seed` belong in the distro; `npm run dev` can stay on
  Windows.

### 4. Web

```bash
cd web
npm install
cp .env.example .env.local   # then fill it in
npm run sync:idl             # copies the built IDL out of target/
npm run db:push
npm run db:seed              # optional: demo records so the UI renders
npm run dev
```

The app runs without the program deployed — record pages read from Postgres. Only
the chain-touching actions will report that the IDL or program id is missing.

---

## Known limitations

Read this section before putting real money anywhere near this.

**1. A single verifier key is the centralization point.** One key, held by this
server, is the only account the program accepts a verdict from. Whoever holds it
can approve or reject any submitted task, which means they can direct every
escrowed bounty in the protocol. The admin can be a multisig; the verifier cannot —
it is one hot key, with no timelock and no second opinion. v2 replaces it with
multi-agent consensus; until then this is the protocol's single largest trust
assumption and it is not hidden.

Three things bound the damage:
- The bounty cap is held on-chain in `Limits`, launched at 50 USDC, and the admin
  can change it — but never above a 1,000 USDC ceiling that is compiled into the
  program. **It bounds one task, not the total:** anyone may claim any open task, so
  a compromised key can reach the cap times the number of open tasks. Size a launch
  around the *sum* of open escrow. An admin-only pause stops new deposits (and
  nothing else) if you need to stop the growth of exposure.
- `set_verifier_authority` lets the admin revoke a leaked key in one transaction
  without redeploying.
- The key can be **operated**, which is a different thing from trusted. A health
  endpoint reports whether the wallet can still pay for verdicts (an empty wallet
  used to look exactly like a broken judge), the app refuses to spend judge quota it
  cannot settle, rotation has no window in which verdicts bounce, and a planner
  checks an admin action against the chain before the multisig signs it. All of it is
  in [docs/verifier-runbook.md](docs/verifier-runbook.md). The scheduled monitor
  records low balances in the dashboard and function logs.

None of these makes it decentralized. They make it survivable.

**2. The program is unaudited.** It compiles clean and passes 49 integration
tests (51 with the test-only build), and it is deployed to devnet — but no third
party has reviewed it. Tests prove the failures I thought to write down. They
say nothing about the ones I did not. Do not put real money on this.

**3. The judge can be wrong.** It is a language model reading prose. The confidence
gate (default 70) routes uncertain rulings to a human instead of settling them, and
the code refuses to settle on any internal contradiction — but a confidently wrong
verdict will pay or refund the wrong party. There is no appeal mechanism on-chain.

**4. The judge's free tier is rate limited, and a limited judge holds tasks.**
Gemini's free tier allows roughly 20 requests per minute. Past that the API
returns 429. The judge now backs off with jitter, waits out a short rate limit
the API itself names, and can fall back to a second Gemini model
(`JUDGE_FALLBACK_MODEL`, off unless set). If it still cannot be asked, the task is
held, and the page says **"This is not a ruling on the work"**: no verdict or
confidence is recorded, and `scripts/retry-stuck.ts` can judge it again once quota
returns. That is the safe failure, but it is a delay, and during a busy demo it can
still look like the judge has stopped working. The fallback is asked only when the
first model gave **no answer**, never because of what it said, so it cannot be used to
shop for a more agreeable judge. Two consequences worth knowing before you show this
to anyone:

- Pick the model deliberately. The newest `gemini-3.x` flash models have the
  tightest free allowance; `gemini-2.5-flash` is the default here because its
  free quota is far larger and it answers this workload in about 1.5s.
- The live test suite paces itself at 4s between calls for the same reason. A
  quota failure in those tests is reported as a skip, not a failure, because a
  429 says nothing about whether the judge rules correctly.

**5. Disputes are minimal.** A task the judge could not settle is HELD, and a
**reviewer** (a wallet on `REVIEWER_ADDRESSES`; off unless set) can rule on it: they
mark each sealed clause pass or fail with a reason, the outcome follows from the
clauses, and the ruling is published, hashed on-chain and labelled as human. But a
reviewer is exactly as trusted as the verifier key, which signs the on-chain verdict,
so this is operational dispute handling and **not decentralisation**. There is no
assignment, no quorum, no notification, and no appeal of a human ruling. And a verdict
that has already landed **cannot be contested**: `Settled` and `Refunded` are terminal
in the program, and a challenge window would need either an off-chain delay the chain
does not enforce or new on-chain instructions that deserve their own audit
([docs/dispute-design.md](docs/dispute-design.md)). If a held task is never ruled on,
the poster can reclaim the bounty once the deadline plus seven days has passed,
whatever the merit of the work, and the task page says so.

**6. The clock is the validator's.** `Clock::get()` is not a precise wall clock;
deadlines are accurate to within a slot or so, which is fine at hour granularity.

**7. A closed destination token account delays settlement.** `submit_verdict`
requires the worker's, the poster's, and the fee destination's token accounts to
exist, on both the approve and reject paths. If one is closed, the verdict
transaction fails. The verifier recreates any missing account idempotently in the
same transaction, which closes the race — but a determined party could still hold
up their own settlement, and the grace-period reclaim is the backstop.

**8. Dust sent to a settled task's escrow address is unrecoverable.** Once a task
settles, its escrow account is closed and the task is terminal. ATA creation is
permissionless, so anyone can recreate that address and send tokens to it, and no
instruction will ever sign for it again. Do not retry a deposit against a settled
task.

**9. Task ids are sequential per creator, so a specific id can be blocked.** The
escrow uses `init`, which fails if the account already exists. Someone who
predicts `(creator, task_id)` can pre-create the escrow ATA and make that one id
unusable. The cost is theirs (rent per blocked id), the poster simply gets the
next id, and no funds are at risk — but it is a cheap nuisance.

**10. `initialize_config` must be run by the program's upgrade authority.** This is
enforced on-chain, and it is what stops a bystander from front-running the setup
transaction and installing themselves as admin and verifier. The consequence: do
not make the program immutable before initializing the config, or the deployment
is unusable.

**11. Nothing on the landing page is a measurement.** Each figure carries a TARGET
(a goal for the beta) or BY DESIGN (a property of the code) tag beside it, and they live
in `web/lib/constants.ts`. The scripted verdict log and the hero instrument are
**illustrations**, headed EXAMPLE, and are not a live feed or a real matter. A test fails
if a timing is stated without being marked as a target, if the word LIVE returns, or if a
record number or the launch cap is hard-coded. The real, measured figures are on the
docket and come from real verdicts.

**Sample data never appears on mainnet.** When `NEXT_PUBLIC_SOLANA_CLUSTER` is mainnet,
demo mode is off even with no database (the app says "record store unavailable"), sample
rows are excluded from every list, total and lookup, the seed scripts refuse to run, and
every screen carries an "unaudited program, bounties capped at N USDC" banner with the
live on-chain cap. The check **fails closed**: any value containing "main" counts, because
the cluster helper reads an unrecognised value as devnet and a typo would otherwise switch
the protection off. Sample rows are recognised by the `demo-` id prefix, a creator nobody
holds, or the seed script's placeholder signature, because `npm run db:seed` used to write
fake settled matters under ordinary ids that nothing marked as samples. **A database that
was already seeded that way keeps those ids**: on mainnet they are excluded anyway, and off
mainnet they are not labelled, so do not run `db:seed` against a database you care about.

**13. The beta runs on a shared hosting address, and wallets may warn about it.**
Wallets such as Phantom can warn about a domain they have not reviewed yet, and about a
transaction they cannot predict. Phantom's documentation does **not** say shared hosting
domains are treated differently, and I could not reproduce either warning, so nothing here
claims a cause. On a shared hosting address the app shows a short notice next to the three
buttons that sign a transaction. It tells people what to check and to not sign if anything
does not match; it never tells anyone to ignore a warning. Moving to a domain of your own
needs no code change: see [docs/custom-domain.md](docs/custom-domain.md).

**12. Background recovery runs daily.** The worker's browser starts the first
verification immediately. Once per day the Vercel monitor checks verifier health
and retries one submission left waiting for at least five minutes. Operators can
run `web/scripts/retry-stuck.ts` for an urgent retry or a larger queue.

---

## Deploying to devnet

Fund the upgrade authority with test SOL from the [Solana Devnet faucet](https://faucet.solana.com/). Build an sBPFv3 binary for uploads and upgrades. Check that the ELF flags report `0x3` and use an sBPFv3-capable deployment CLI such as Agave 4.4.1.

```bash
cargo-build-sbf --arch v3 --tools-version v1.57 --manifest-path programs/rubric/Cargo.toml
readelf -h target/deploy/rubric.so | grep Flags
solana program deploy target/deploy/rubric.so \
  --program-id F2Uo5JUfGQtho8s9ZbwcpWBd8iJ4XvBqamUaqdjcrRxz \
  --url devnet
```

### The devnet deployment

```
Program Id   F2Uo5JUfGQtho8s9ZbwcpWBd8iJ4XvBqamUaqdjcrRxz
ProgramData  5fhXV18Qs7U5dtfaRL2neoa2sAMezKr6Pjuuxmc23QiH
Config PDA   4q6XLrWj6FTJA2YnC5S9ZKDEahMVTEYZ6mX9td35fMX2   (initialized)
Limits PDA   CdAnfnDRSrWkQGHUxUhMJa1BcPg1RCzWPMCAbVC1UmXM   (50 test USDC per bounty)
Binary       338,128 bytes, sBPFv3
Deployed at  slot 531440933
```

The [program upgrade](https://explorer.solana.com/tx/63yEDahVHUEBH8ws2dyDwXkBZqh5SYLLhnQHzWyDQc5bvrjNyjNWW8tGido37bYkCmqfExjm17uqaEktdVBViE8o?cluster=devnet) and [bounty cap initialization](https://explorer.solana.com/tx/eMxnvZz3n4cFeUhPbhhB7397hGij7hBBvxNLDUvYpCBRb1QeE9VE7CoPi8vhsncLB34V6JcopEARFSq3Md8eKDA?cluster=devnet) are public on Devnet. A larger binary can require additional account rent and a separately funded upload buffer.

Do **not** `solana program close` this program to redeploy it: a closed program id can never
be reused (*"Program ... has been closed, use a new Program Id"*), and the web app, the
`Config` and every task name this address.

**Whoever holds the upgrade authority is the only account that can initialize the
config.** That falls out of the front-running fix in `initialize_config`: the
signer must equal `program_data.upgrade_authority_address`. So before the admin
can be a wallet you control, the upgrade authority has to be moved to it:

```bash
solana program set-upgrade-authority F2Uo5JUfGQtho8s9ZbwcpWBd8iJ4XvBqamUaqdjcrRxz \
  --new-upgrade-authority <YOUR_WALLET> --url devnet
```

Then initialize the config once, **from the wallet that holds the upgrade
authority** — the instruction requires the signer to be that account:

```bash
solana-keygen new --no-bip39-passphrase -o verifier.json
solana-keygen pubkey verifier.json
```

Put that pubkey in `initialize_config`, and the secret key in
`VERIFIER_SECRET_KEY`. **Never commit `verifier.json`** — `.gitignore` already
excludes it.

**Do not deploy to mainnet from this repo's tooling.** That step is yours to run
deliberately, after an audit, and after testing on devnet with a $1 bounty.

### Devnet smoke test

1. Create a task with three clauses and a 1 USDC bounty. Check the confirmation
   modal's hash matches what `/api/tasks` returned.
2. Open `/task/[id]`. Confirm the clause hash on screen matches the `rubric_hash`
   on the Task PDA in Solana Explorer.
3. Submit deliberately non-compliant work. Watch it get REJECTED with a cited
   clause, and the bounty return to the poster.
4. Create another. Submit compliant work. Watch it settle to the worker minus the
   2% fee.
5. Create a third with a short window, let it expire, and reclaim it.

### Guided demo

Open the public walkthrough to compare markets, verify a Devnet payout and refund, and inspect a controlled missing-evidence result. [Guided demo](https://rubric-protocol-coingecko.vercel.app/demo)

---

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for scope, setup, the checks
to run, and how to report a security issue privately.

## License

MIT. See [LICENSE](LICENSE).
