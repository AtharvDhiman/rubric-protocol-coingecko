/**
 * Server-side Anchor client.
 *
 * Reads on-chain state and signs the one instruction the server is allowed to
 * sign: `submit_verdict`. The verifier keypair never leaves this process.
 *
 * The IDL is loaded from disk at runtime rather than imported, because it is a
 * build artefact (`anchor build` writes `target/idl/rubric.json`) that does not
 * exist in a fresh checkout. A static import would make the whole app fail to
 * compile before you have ever run the Rust toolchain; this way, the UI works
 * against the database and only the chain-touching routes complain.
 */

import "server-only";

import fs from "node:fs";
import path from "node:path";
import bs58 from "bs58";
import { AnchorProvider, Program, BN, type Idl } from "@anchor-lang/core";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
  type Commitment,
} from "@solana/web3.js";

import { createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";

import { rpcUrl } from "../env";
import type { ProtocolLimits } from "../limits";
import {
  associatedTokenAddress,
  configPda,
  escrowAddress,
  limitsPda,
  programId,
  taskPda,
  TOKEN_PROGRAM_ID,
} from "../solana";
import { selectVerifierKeypair } from "./verifier-keypair";

/** Where `npm run sync:idl` puts the built IDL, and the raw build location. */
const IDL_CANDIDATES = [
  path.join(process.cwd(), "lib", "idl", "rubric.json"),
  path.join(process.cwd(), "..", "target", "idl", "rubric.json"),
];

let cachedIdl: Idl | null = null;

export function loadIdl(): Idl {
  if (cachedIdl) return cachedIdl;
  for (const candidate of IDL_CANDIDATES) {
    try {
      // turbopackIgnore: the path is computed at runtime, so the bundler would
      // otherwise trace the whole project into the serverless output. The IDL
      // is a build artefact read from disk on purpose.
      // The paths are computed at runtime and cannot be traced by the bundler.
      cachedIdl = JSON.parse(
        fs.readFileSync(/*turbopackIgnore: true*/ candidate, "utf8")
      ) as Idl;
      return cachedIdl;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error(
    "Rubric IDL not found. Run `anchor build` at the repo root, then " +
      "`npm run sync:idl` from web/. Looked in: " +
      IDL_CANDIDATES.join(", ")
  );
}

export function serverConnection(commitment: Commitment = "confirmed"): Connection {
  return new Connection(rpcUrl(), commitment);
}

type SignableTransaction = Transaction | VersionedTransaction;

/**
 * The minimal wallet an AnchorProvider needs.
 *
 * Anchor ships a `Wallet` class, but only its CommonJS build exports it
 * statically - the ESM build attaches it at runtime, so a bundler cannot see it
 * and the build fails. Twelve lines here is a better trade than importing a
 * deep internal path that may move.
 */
class KeypairWallet {
  constructor(readonly payer: Keypair) {}

  get publicKey(): PublicKey {
    return this.payer.publicKey;
  }

  async signTransaction<T extends SignableTransaction>(tx: T): Promise<T> {
    if (tx instanceof VersionedTransaction) {
      tx.sign([this.payer]);
    } else {
      tx.partialSign(this.payer);
    }
    return tx;
  }

  async signAllTransactions<T extends SignableTransaction>(txs: T[]): Promise<T[]> {
    return Promise.all(txs.map((tx) => this.signTransaction(tx)));
  }
}

/**
 * An Anchor program handle signed by the verifier keypair.
 *
 * Only ever used for `submit_verdict`. Creating it loads the secret, so do not
 * call it from a route that does not need to sign.
 */
export function verifierProgram(signer: Keypair): Program {
  const connection = serverConnection();
  const wallet = new KeypairWallet(signer);
  const provider = new AnchorProvider(connection, wallet as never, {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });
  return new Program(loadIdl(), provider);
}

/** A read-only program handle. Does NOT touch the secret key. */
export function readOnlyProgram(): Program {
  const connection = serverConnection();
  // A wallet that cannot sign. Reads never need to, and making the methods
  // throw means a future code path that accidentally tries to sign with the
  // read-only handle fails loudly instead of silently using the wrong key.
  const provider = new AnchorProvider(
    connection,
    {
      publicKey: PublicKey.default,
      signTransaction: async () => {
        throw new Error("read-only provider cannot sign");
      },
      signAllTransactions: async () => {
        throw new Error("read-only provider cannot sign");
      },
    } as never,
    { commitment: "confirmed" }
  );
  return new Program(loadIdl(), provider);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface OnChainConfig {
  admin: PublicKey;
  verifierAuthority: PublicKey;
  /** The single mint this deployment escrows in. Pinned by `create_task`. */
  bountyMint: PublicKey;
  feeBps: number;
  feeDestination: PublicKey;
}

/**
 * The shape Anchor decodes a Config account into. Declared by hand because the
 * generated types in target/types only exist after `anchor build`, and this
 * module has to compile without them.
 */
interface RawConfigAccount {
  admin: PublicKey;
  verifierAuthority: PublicKey;
  bountyMint: PublicKey;
  feeBps: number;
  feeDestination: PublicKey;
}

interface RawTaskAccount {
  creator: PublicKey;
  taskId: { toString(): string };
  worker: PublicKey | null;
  mint: PublicKey;
  rubricHash: number[];
  submissionHash: number[] | null;
  bountyAmount: { toString(): string };
  deadline: { toString(): string };
  state: Record<string, unknown>;
  verdict: { approved: boolean; confidence: number; reasoningHash: number[]; decidedAt: { toString(): string } } | null;
}

/** Anchor's `program.account` namespace is keyed by account name at runtime. */
type AccountNamespace = Record<
  string,
  {
    fetch(address: PublicKey, commitment?: Commitment): Promise<unknown>;
    /** Resolves to null, instead of throwing, when the account does not exist. */
    fetchNullable(address: PublicKey): Promise<unknown | null>;
  }
>;

export async function fetchConfig(): Promise<OnChainConfig> {
  const program = readOnlyProgram();
  const accounts = program.account as unknown as AccountNamespace;
  const account = (await accounts.config.fetch(configPda())) as RawConfigAccount;
  return {
    admin: account.admin,
    verifierAuthority: account.verifierAuthority,
    bountyMint: account.bountyMint,
    feeBps: account.feeBps,
    feeDestination: account.feeDestination,
  };
}

/** What Anchor decodes a Limits account into. See `RawConfigAccount` for why it is declared by hand. */
interface RawLimitsAccount {
  maxBounty: { toString(): string };
  paused: boolean;
}

/**
 * The protocol limits, or null when the Limits account has not been created yet.
 *
 * Null is a real and expected state: a deployment that has just been upgraded to
 * a program that requires `Limits` has none until the admin runs the one-time
 * setup. Callers must treat it as "cannot create tasks", never as "no cap" - see
 * `evaluateCreate` in lib/limits.ts.
 *
 * Read from the chain on every call rather than cached. The cap and the pause
 * switch are admin levers meant to take effect immediately, and a cached "not
 * paused" is precisely the wrong thing to be serving during an incident.
 */
export async function fetchLimits(): Promise<ProtocolLimits | null> {
  const program = readOnlyProgram();
  const accounts = program.account as unknown as AccountNamespace;
  const raw = (await accounts.limits.fetchNullable(
    limitsPda()
  )) as RawLimitsAccount | null;
  if (raw === null) return null;
  return { maxBounty: BigInt(raw.maxBounty.toString()), paused: raw.paused };
}

export type OnChainTaskState =
  | "open"
  | "submitted"
  | "settled"
  | "refunded"
  | "unknown";

export interface OnChainTask {
  address: PublicKey;
  creator: PublicKey;
  taskId: bigint;
  worker: PublicKey | null;
  mint: PublicKey;
  rubricHashHex: string;
  submissionHashHex: string | null;
  bountyAmount: bigint;
  deadline: number;
  state: OnChainTaskState;
  approved: boolean | null;
  confidence: number | null;
  reasoningHashHex: string | null;
  decidedAt: number | null;
}

function bytesToHex(bytes: number[] | Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function readState(state: Record<string, unknown>): OnChainTaskState {
  const key = Object.keys(state ?? {})[0];
  if (key === "open" || key === "submitted" || key === "settled" || key === "refunded") {
    return key;
  }
  return "unknown";
}

/**
 * Fetch a task from the chain. Returns null if the account does not exist -
 * which is the normal case for a task whose create transaction has not
 * confirmed yet.
 */
export async function fetchTask(
  creator: PublicKey,
  taskId: bigint,
  commitment?: Commitment
): Promise<OnChainTask | null> {
  const program = readOnlyProgram();
  const accounts = program.account as unknown as AccountNamespace;
  const address = taskPda(creator, taskId);
  let account: RawTaskAccount;
  try {
    account = (await accounts.task.fetch(address, commitment)) as RawTaskAccount;
  } catch {
    return null;
  }

  return {
    address,
    creator: account.creator,
    taskId: BigInt(account.taskId.toString()),
    worker: account.worker ?? null,
    mint: account.mint,
    rubricHashHex: bytesToHex(account.rubricHash),
    submissionHashHex: account.submissionHash
      ? bytesToHex(account.submissionHash)
      : null,
    bountyAmount: BigInt(account.bountyAmount.toString()),
    deadline: Number(account.deadline.toString()),
    state: readState(account.state),
    approved: account.verdict ? account.verdict.approved : null,
    confidence: account.verdict ? account.verdict.confidence : null,
    reasoningHashHex: account.verdict ? bytesToHex(account.verdict.reasoningHash) : null,
    decidedAt: account.verdict ? Number(account.verdict.decidedAt.toString()) : null,
  };
}

// ---------------------------------------------------------------------------
// The one write the server performs
// ---------------------------------------------------------------------------

/**
 * Sign and send `submit_verdict`.
 *
 * The caller is responsible for having established that the task is genuinely
 * `Submitted` on-chain first - see the idempotency check in the verify route.
 * This function does not decide anything; it transmits a decision.
 */
/**
 * Build idempotent "create this ATA if it is missing" instructions for the three
 * payout destinations.
 *
 * `submit_verdict` requires all three token accounts to exist, on BOTH the
 * approve and reject branches, because Anchor deserializes every account before
 * the handler branches. That is a liveness hazard: a worker who closes their own
 * zero-balance token account after submitting - or an admin who never created
 * the fee destination's account for this mint - makes the task unsettleable, and
 * a task stuck in `Submitted` can only be freed by the grace-period reclaim a
 * week later.
 *
 * ATA creation is permissionless (only the funder signs), so the verifier can
 * simply create any that are missing. Doing it as preInstructions in the SAME
 * transaction is what makes it safe: there is no window in which someone
 * re-closes the account between our check and the verdict.
 *
 * The idempotent variant is a no-op when the account already exists, so this
 * costs one extra instruction and nothing else in the normal case.
 */
function ataPreInstructions(
  payer: PublicKey,
  mint: PublicKey,
  owners: PublicKey[]
) {
  const seen = new Set<string>();
  const instructions = [];
  for (const owner of owners) {
    const key = owner.toBase58();
    if (seen.has(key)) continue;
    seen.add(key);
    instructions.push(
      createAssociatedTokenAccountIdempotentInstruction(
        payer,
        associatedTokenAddress(mint, owner),
        owner,
        mint
      )
    );
  }
  return instructions;
}

export async function sendVerdict(params: {
  creator: PublicKey;
  taskId: bigint;
  worker: PublicKey;
  mint: PublicKey;
  approved: boolean;
  confidence: number;
  reasoningHash: Uint8Array;
  beforeBroadcast: (attempt: { signature: string; lastValidBlockHeight: number }) => Promise<unknown>;
}): Promise<string> {
  const config = await fetchConfig();

  // Sign with whichever configured key the chain trusts RIGHT NOW. During a
  // rotation that is what removes the window in which every verdict bounces: the
  // app follows the admin's on-chain change instead of needing a redeploy in step
  // with it. If no configured key matches there is nothing valid to sign with, and
  // saying so here is better than sending a transaction the program must reject.
  const signer = selectVerifierKeypair(config.verifierAuthority);
  if (!signer) {
    throw new Error(
      "No configured verifier key matches the on-chain verifier authority " +
        `${config.verifierAuthority.toBase58()}.`
    );
  }
  const program = verifierProgram(signer);
  const task = taskPda(params.creator, params.taskId);
  const verifier = signer.publicKey;

  const tx = await program.methods
    .submitVerdict(
      params.approved,
      params.confidence,
      Array.from(params.reasoningHash)
    )
    .accounts({
      verifier,
      config: configPda(),
      task,
      mint: params.mint,
      escrow: escrowAddress(task, params.mint),
      worker: params.worker,
      // Anchor encodes a missing optional account as the program ID.
      workerTokenAccount: params.approved ? associatedTokenAddress(params.mint, params.worker) : program.programId,
      creator: params.creator,
      creatorTokenAccount: associatedTokenAddress(params.mint, params.creator),
      feeDestination: config.feeDestination,
      feeDestinationTokenAccount: associatedTokenAddress(
        params.mint,
        config.feeDestination
      ),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .preInstructions(
      ataPreInstructions(verifier, params.mint, [
        ...(params.approved ? [params.worker] : []),
        params.creator,
        config.feeDestination,
      ])
    )
    .transaction();
  const connection = program.provider.connection;
  const block = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = signer.publicKey;
  tx.recentBlockhash = block.blockhash;
  tx.sign(signer);
  if (!tx.signature) throw new Error("The verdict transaction was not signed.");
  const signature = bs58.encode(tx.signature);
  await params.beforeBroadcast({ signature, lastValidBlockHeight: block.lastValidBlockHeight });
  const sent = await connection.sendRawTransaction(tx.serialize(), { preflightCommitment: "confirmed", skipPreflight: false });
  if (sent !== signature) throw new Error("The RPC returned an unexpected verdict signature.");
  const confirmation = await connection.confirmTransaction({ ...block, signature }, "finalized");
  if (confirmation.value.err) throw new Error("The verdict transaction failed on-chain.");
  return signature;
}

type TaskReceiptInstruction = "create_task" | "submit_work" | "reclaim_expired" | "submit_verdict";

async function checkTaskReceipt(
  signature: string,
  task: PublicKey,
  instructionName: TaskReceiptInstruction,
  commitment: "confirmed" | "finalized",
  expectedArgs?: Buffer,
) {
  const tx = await serverConnection(commitment).getTransaction(signature, { commitment, maxSupportedTransactionVersion: 0 });
  if (!tx) return { status: "unavailable", reason: `Transaction is not ${commitment} on this cluster yet.` } as const;
  if (!tx.meta || tx.meta.err) return { status: "mismatch", reason: "Transaction failed on-chain." } as const;
  if (tx.transaction.signatures[0] !== signature) {
    return { status: "mismatch", reason: "The RPC returned a different transaction signature." } as const;
  }
  const instruction = loadIdl().instructions.find(item => item.name === instructionName);
  const taskIndex = instruction?.accounts.findIndex(account => account.name === "task") ?? -1;
  if (!instruction || taskIndex < 0) throw new Error("Task receipt instruction is missing from the IDL.");
  const discriminator = Buffer.from(instruction.discriminator);
  const id = programId();
  const message = tx.transaction.message;
  const keys = message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses });
  const matches = message.compiledInstructions.some(entry => {
    if (!keys.get(entry.programIdIndex)?.equals(id) || !keys.get(entry.accountKeyIndexes[taskIndex])?.equals(task)) return false;
    const data = Buffer.from(entry.data);
    return data.subarray(0, discriminator.length).equals(discriminator) &&
      (!expectedArgs || data.subarray(discriminator.length).equals(expectedArgs));
  });
  return matches ? { status: "verified", slot: tx.slot } as const : {
    status: "mismatch", reason: "Transaction does not contain the requested Rubric instruction for this task.",
  } as const;
}

export async function verifyTaskReceipt(
  signature: string, task: PublicKey, instructionName: Exclude<TaskReceiptInstruction, "submit_verdict">,
) {
  const result = await checkTaskReceipt(signature, task, instructionName, "confirmed");
  return result.status === "verified" ? { ok: true } : { ok: false, reason: result.reason };
}

export function verifyFinalizedVerdictReceipt(signature: string, task: PublicKey, verdict: {
  approved: boolean; confidence: number; reasoningHashHex: string;
}) {
  // The Anchor instruction encodes a bool, a u8 and a fixed 32-byte digest after the discriminator.
  const args = Buffer.concat([
    Buffer.from([verdict.approved ? 1 : 0, verdict.confidence]), Buffer.from(verdict.reasoningHashHex, "hex"),
  ]);
  return checkTaskReceipt(signature, task, "submit_verdict", "finalized", args);
}

export { BN, Transaction };
