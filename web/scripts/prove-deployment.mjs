/**
 * Prove the deployed judge and verifier keys are not merely present but CORRECT.
 *
 * Setting a secret in a hosting dashboard tells you a value exists. It does not
 * tell you it is the right value, and Vercel's Secret type cannot be read back.
 * The only honest check is to run the thing: submit work through the deployed
 * API, let the deployed judge rule on it, and see whether the deployed verifier
 * key can actually sign `submit_verdict` — which the program only accepts from
 * the pubkey recorded in `config.verifier_authority`.
 *
 * A wrong GEMINI_API_KEY shows up as a held task. A wrong VERIFIER_SECRET_KEY
 * shows up as a settle that the chain rejects. Both are visible from outside.
 *
 *   SIGNER_KEYPAIR_JSON='[...]' TASK_ID=... npx tsx scripts/prove-deployment.mjs
 *
 * SIGNER_KEYPAIR_PATH avoids putting the key in the command line or environment.
 * For a market proof, WORKER_KEYPAIR_PATH supplies a separate funded Devnet worker.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync, getAccount } from "@solana/spl-token";
import { AnchorProvider, Program } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";

import { hashSubmissionHex, hashVerdictHex, fromHex, toHex } from "../lib/hash.ts";
import { workerAuthMessage } from "../lib/worker-auth.ts";

const require_ = createRequire(import.meta.url);
const BN = require_("bn.js");

const APP = process.env.APP_URL ?? "https://rubric-protocol.vercel.app";
const RPC = process.env.RPC_URL ?? "https://api.devnet.solana.com";
const TASK_ID = process.env.TASK_ID;
const monitorSecret = process.env.PROOF_MONITOR_SECRET;
const KEYPAIR_JSON = process.env.SIGNER_KEYPAIR_PATH
  ? fs.readFileSync(process.env.SIGNER_KEYPAIR_PATH, "utf8")
  : process.env.SIGNER_KEYPAIR_JSON;
const MARKET_MINT = process.env.MARKET_MINT
  ? new PublicKey(process.env.MARKET_MINT).toBase58()
  : null;
const MARKET_VOLUME_FLOOR_USD = Number(process.env.MARKET_VOLUME_FLOOR_USD ?? 20_000);
if (MARKET_MINT && (!Number.isSafeInteger(MARKET_VOLUME_FLOOR_USD) || MARKET_VOLUME_FLOOR_USD <= 0)) {
  throw new Error("MARKET_VOLUME_FLOOR_USD must be a positive whole dollar amount.");
}
const marketClause = MARKET_MINT
  ? `COINGECKO_TOKEN:${MARKET_MINT} POLICY_V1 volume24hUsd >= ${MARKET_VOLUME_FLOOR_USD} USD`
  : null;

if (!KEYPAIR_JSON) {
  console.error("Set SIGNER_KEYPAIR_PATH or SIGNER_KEYPAIR_JSON.");
  process.exit(1);
}

const signer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(KEYPAIR_JSON)));
const worker = process.env.WORKER_KEYPAIR_PATH
  ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.WORKER_KEYPAIR_PATH, "utf8"))))
  : signer;
const idl = JSON.parse(fs.readFileSync("lib/idl/rubric.json", "utf8"));
const programId = new PublicKey(idl.address);
const conn = new Connection(RPC, "confirmed");

if (MARKET_MINT && await conn.getGenesisHash() !== "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") {
  throw new Error("The market settlement proof requires Solana Devnet.");
}

class LocalWallet {
  constructor(kp) {
    this.payer = kp;
    this.publicKey = kp.publicKey;
  }
  async signTransaction(tx) {
    if (tx instanceof VersionedTransaction) tx.sign([this.payer]);
    else tx.partialSign(this.payer);
    return tx;
  }
  async signAllTransactions(txs) {
    return Promise.all(txs.map((t) => this.signTransaction(t)));
  }
}

const programFor = keypair => new Program(
  idl,
  new AnchorProvider(conn, new LocalWallet(keypair), { commitment: "confirmed" })
);
const program = programFor(signer);

async function api(route, init) {
  const r = await fetch(`${APP}${route}`, init);
  let body = null;
  try {
    body = await r.json();
  } catch {
    /* not every response carries JSON */
  }
  return { ok: r.ok, status: r.status, body };
}

const json = (payload) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(payload),
});

if (MARKET_MINT) {
  const health = await api("/api/health/verifier");
  if (!health.ok || health.body?.canSettle !== true) {
    throw new Error("The deployed verifier must be healthy before creating a market proof task.");
  }
  const limits = await api("/api/limits");
  if (!limits.ok || !limits.body?.initialised || limits.body.paused || BigInt(limits.body.maxBounty) < 1_000_000n) {
    throw new Error("The deployed program must accept a 1 USDC test bounty.");
  }
}

const SUBMISSION = MARKET_MINT
  ? `Devnet demonstration for ${MARKET_MINT}. Use the live CoinGecko snapshot to check the sealed 24-hour volume floor. Source: https://www.geckoterminal.com/solana/tokens/${MARKET_MINT}`
  : [
  "Rewrote the importer around a streaming parser rather than reading the file",
  "into memory. Peak RSS on the 2 GB fixture is 190 MB, measured with",
  "/usr/bin/time -v across three runs, so it stays well under the 256 MB ceiling.",
  "The existing suite passes unchanged: 61 tests, no modifications to any",
  "assertion. Malformed rows now raise with the source line number attached and",
  "are collected into a report at the end rather than being skipped silently, so",
  "a bad row is visible instead of vanishing.",
].join(" ");

// ---------------------------------------------------------------------------

/**
 * Seal a throwaway task to prove against, rather than borrowing one someone is
 * mid-way through. Existing tasks may already carry a staged submission from
 * another wallet, and overwriting it is exactly what the submit endpoint's
 * authentication is there to prevent.
 */
async function sealProofTask() {
  const deadline = Math.floor(Date.now() / 1000) + 24 * 3600;
  const baseUnits = 1_000_000;
  const cfgMint = new PublicKey(
    process.env.MINT ?? "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"
  );
  const draft = await api(
    "/api/tasks",
    json({
      title: MARKET_MINT ? "Devnet demo — verify Long Tail token volume" : "Deployment check — port the CSV importer to streaming",
      clauses: marketClause ? [marketClause] : [
        "The importer handles a 2 GB file without exceeding 256 MB of memory.",
        "Existing tests pass unchanged.",
        "Malformed rows are reported with a line number, not swallowed.",
      ],
      category: MARKET_MINT ? "Verification" : "Code",
      bountyAmount: String(baseUnits),
      deadline,
      mint: cfgMint.toBase58(),
      creatorAddress: signer.publicKey.toBase58(),
    })
  );
  if (!draft.ok) throw new Error(`draft failed: ${JSON.stringify(draft.body)}`);

  const id8 = Buffer.alloc(8);
  id8.writeBigUInt64LE(BigInt(draft.body.taskId));
  const pda = PublicKey.findProgramAddressSync(
    [Buffer.from("task"), signer.publicKey.toBytes(), id8],
    programId
  )[0];

  const sig = await program.methods
    .createTask(
      new BN(draft.body.taskId),
      Array.from(fromHex(draft.body.rubricHash)),
      new BN(baseUnits),
      new BN(deadline)
    )
    .accounts({
      creator: signer.publicKey,
      task: pda,
      mint: cfgMint,
      creatorTokenAccount: getAssociatedTokenAddressSync(cfgMint, signer.publicKey),
    })
    .rpc();

  const ok = await api("/api/tasks/confirm", json({ id: draft.body.id, signature: sig, kind: "create" }));
  if (!ok.ok) throw new Error(`confirm failed: ${JSON.stringify(ok.body)}`);
  console.log("  sealed a fresh task for this check:", draft.body.id);
  return draft.body.id;
}

const taskId = TASK_ID ?? (await sealProofTask());
const detail = await api(`/api/tasks/${taskId}`);
if (!detail.ok) {
  console.error("Could not read the task:", detail.status, JSON.stringify(detail.body));
  process.exit(1);
}
const task = detail.body.task;
if (marketClause && (task.clauses.length !== 1 || task.clauses[0] !== marketClause)) {
  throw new Error("This task does not use the market proof's sealed volume clause.");
}
console.log("Proving the deployment");
console.log("  app        :", APP);
console.log("  task       :", task.title);
console.log("  state      :", task.state);
console.log("  poster     :", task.creatorAddress);
console.log("  worker     :", worker.publicKey.toBase58());

const mint = new PublicKey(task.mint);
const ata = getAssociatedTokenAddressSync(mint, worker.publicKey);
if (!worker.publicKey.equals(signer.publicKey) && !(await conn.getAccountInfo(ata))) {
  const createAta = createAssociatedTokenAccountIdempotentInstruction(
    signer.publicKey, ata, worker.publicKey, mint
  );
  await sendAndConfirmTransaction(conn, new Transaction().add(createAta), [signer]);
}
const before = (await getAccount(conn, ata)).amount;
console.log("  Worker USDC before:", Number(before) / 1e6);

// --- 1. submit through the deployed API, signed --------------------------
const submissionHash = hashSubmissionHex(SUBMISSION);
const issuedAt = new Date().toISOString();
const proofSig = ed25519.sign(
  new TextEncoder().encode(
    workerAuthMessage({
      taskId,
      workerAddress: worker.publicKey.toBase58(),
      submissionHash,
      issuedAt,
    })
  ),
  worker.secretKey.slice(0, 32)
);

const submit = await api(
  `/api/tasks/${taskId}/submit`,
  json({
    content: SUBMISSION,
    workerAddress: worker.publicKey.toBase58(),
    proof: { signature: bs58.encode(proofSig), issuedAt },
  })
);
console.log("\n  [1] POST /submit ->", submit.status, submit.ok ? "accepted" : JSON.stringify(submit.body));
if (!submit.ok) process.exit(1);

// --- 2. seal the submission on-chain -------------------------------------
const id8 = Buffer.alloc(8);
id8.writeBigUInt64LE(BigInt(task.onchainTaskId));
const taskPda = PublicKey.findProgramAddressSync(
  [Buffer.from("task"), new PublicKey(task.creatorAddress).toBytes(), id8],
  programId
)[0];

const sig = await programFor(worker).methods
  .submitWork(Array.from(fromHex(submit.body.submissionHash)))
  .accounts({
    worker: worker.publicKey,
    task: taskPda,
    mint,
    workerTokenAccount: ata,
  })
  .rpc();
console.log("  [2] submit_work  ->", sig.slice(0, 24) + "…");

const confirm = await api("/api/tasks/confirm", json({ id: taskId, signature: sig, kind: "submit" }));
console.log("  [3] confirm      ->", confirm.status, confirm.body?.state ?? JSON.stringify(confirm.body));
if (!confirm.ok) process.exit(1);

// --- 3. the actual test: the deployed judge, and the deployed verifier key -
let verdict;
if (monitorSecret) {
  const confirmedAt = Date.parse(confirm.body.submittedAt ?? "") || Date.now();
  const delay = Math.max(0, confirmedAt + 305_000 - Date.now());
  console.log(`\n  [4] Waiting ${Math.ceil(delay / 1_000)} seconds for background retry eligibility…`);
  await wait(delay);
  verdict = await api("/api/cron/monitor", {
    headers: { authorization: `Bearer ${monitorSecret}` },
    redirect: "error",
  });
  if (!verdict.ok || verdict.body?.outcome !== "settled") {
    throw new Error(`Background retry did not settle the task: ${verdict.status} ${verdict.body?.outcome ?? ""}`);
  }
} else {
  console.log("\n  [4] POST /verify — this exercises both configured keys…");
  verdict = await api(`/api/tasks/${taskId}/verify`, { method: "POST" });
}
console.log("      status  :", verdict.status);
console.log("      outcome :", verdict.body?.outcome ?? "(none)");
if (verdict.body?.summary) console.log("      summary :", String(verdict.body.summary).slice(0, 160));
if (verdict.body?.error) console.log("      error   :", verdict.body.error);

const after = await api(`/api/tasks/${taskId}`);
const finalState = after.body?.task?.state;
const held = after.body?.task?.heldReason;
console.log("\n  final state:", finalState);
if (held) console.log("  held reason:", held);

const workerBalance = (await getAccount(conn, ata)).amount;
const workerDelta = workerBalance - before;
console.log("  Worker USDC after:", Number(workerBalance) / 1e6, `(delta ${Number(workerDelta) / 1e6})`);

console.log("\n" + "-".repeat(60));
if (finalState === "SETTLED" || finalState === "REFUNDED") {
  if (MARKET_MINT) {
    const published = after.body.task.verdictJson;
    if (monitorSecret) {
      const review = published?.agentReview;
      if (review?.agreement !== "agreed" || review.agents?.length !== 2 ||
          !review.agents.some(agent => agent.role === "judge") ||
          !review.agents.some(agent => agent.role === "market-auditor")) {
        throw new Error("The background verdict is missing the two independent agent reviews.");
      }
      console.log("  Agreed agent reviews:", review.agents.map(agent => `${agent.role} (${agent.model})`).join(", "));
    }
    const snapshot = published?.marketEvidence?.find(item => item.address === MARKET_MINT);
    if (typeof snapshot?.volume24hUsd !== "number") {
      throw new Error("The ruling is missing the CoinGecko volume snapshot.");
    }
    const shouldSettle = snapshot.volume24hUsd >= MARKET_VOLUME_FLOOR_USD;
    const check = published.marketChecks?.find(item => item.mint === MARKET_MINT);
    if (check?.policy?.version !== 1 || !check.evidenceHash || check.result !== (shouldSettle ? "APPROVED" : "REJECTED")) {
      throw new Error("The published deterministic evidence does not match the sealed versioned policy.");
    }
    if ((finalState === "SETTLED") !== shouldSettle || published.approved !== shouldSettle) {
      throw new Error("The decision does not match the sealed volume floor.");
    }
    const onchainTask = await program.account.task.fetch(taskPda);
    if (!worker.publicKey.equals(new PublicKey(task.creatorAddress))) {
      const configPda = PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0];
      const { feeBps } = await program.account.config.fetch(configPda);
      const bounty = BigInt(task.bountyAmount);
      const expectedDelta = shouldSettle ? bounty - (bounty * BigInt(feeBps)) / 10_000n : 0n;
      if (workerDelta !== expectedDelta) {
        throw new Error("The worker's Devnet USDC balance does not match the settlement.");
      }
    }
    const reasoningHash = hashVerdictHex(published);
    const chainHash = onchainTask.verdict?.reasoningHash;
    if (!chainHash || reasoningHash !== toHex(Uint8Array.from(chainHash))) {
      throw new Error("The public evidence and verdict do not match Solana's reasoning hash.");
    }
    console.log("  CoinGecko 24h volume:", snapshot.volume24hUsd, "USD");
    console.log("  observed:", snapshot.fetchedAt, snapshot.sourceUrl);
    console.log("  receipt:", `${APP}/task/${taskId}`);
    console.log("  sealed:", `https://explorer.solana.com/tx/${after.body.task.txCreate}?cluster=devnet`);
    console.log("  submitted:", `https://explorer.solana.com/tx/${after.body.task.txSubmit}?cluster=devnet`);
    console.log("  settlement:", `https://explorer.solana.com/tx/${after.body.task.txSettle}?cluster=devnet`);
    console.log("  verdict and evidence match the on-chain reasoning hash:", reasoningHash);
  }
  console.log("BOTH KEYS CORRECT.");
  console.log("  The judge returned a ruling, and the verifier key was accepted");
  console.log("  by the program — which only accepts config.verifier_authority.");
} else if (finalState === "HELD") {
  console.log("JUDGE REACHABLE, BUT THE TASK WAS HELD.");
  console.log("  Read the held reason above: an API-quota message means the");
  console.log("  Gemini key works but is rate limited; anything else means the");
  console.log("  judge ruled but was not confident enough to settle.");
  console.log("  The verifier key is NOT yet proven — nothing tried to sign.");
} else {
  console.log("SOMETHING IS WRONG. State is", finalState);
}
if (MARKET_MINT && finalState !== "SETTLED" && finalState !== "REFUNDED") process.exitCode = 1;
