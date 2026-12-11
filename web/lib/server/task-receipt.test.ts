import { afterEach, expect, it, vi } from "vitest";
import { Connection, Keypair, TransactionInstruction, TransactionMessage } from "@solana/web3.js";
import { loadIdl, verifyFinalizedVerdictReceipt, verifyTaskReceipt } from "./program";

const program = Keypair.generate().publicKey;
const task = Keypair.generate().publicKey;
const signer = Keypair.generate().publicKey;
const otherTask = Keypair.generate().publicKey;
const otherProgram = Keypair.generate().publicKey;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function receipt(programId = program, taskAddress = task, instruction = "submit_work", err: unknown = null, args = Buffer.alloc(0)) {
  vi.stubEnv("NEXT_PUBLIC_PROGRAM_ID", program.toBase58());
  const idl = loadIdl().instructions.find(item => item.name === instruction)!;
  const ix = new TransactionInstruction({
    programId,
    keys: idl.accounts.map(({ name }) => name === "task"
      ? { pubkey: taskAddress, isSigner: false, isWritable: true }
      : { pubkey: signer, isSigner: true, isWritable: true }),
    data: Buffer.concat([Buffer.from(idl.discriminator), args]),
  });
  const message = new TransactionMessage({ payerKey: signer, recentBlockhash: otherTask.toBase58(), instructions: [ix] });
  return vi.spyOn(Connection.prototype, "getTransaction").mockResolvedValue({
    slot: 100, meta: { err }, transaction: { signatures: ["fixture"], message: message.compileToV0Message() },
  } as unknown as Awaited<ReturnType<Connection["getTransaction"]>>);
}

it("accepts a successful receipt linked to its exact task and instruction", async () => {
  receipt();
  expect(await verifyTaskReceipt("fixture", task, "submit_work")).toEqual({ ok: true });
});

it("declines evidence from a different program", async () => {
  receipt(otherProgram);
  expect(await verifyTaskReceipt("fixture", task, "submit_work")).toMatchObject({ ok: false });
});

it("declines evidence for a different task or action", async () => {
  receipt(program, otherTask);
  expect(await verifyTaskReceipt("fixture", task, "submit_work")).toMatchObject({ ok: false });
  expect(await verifyTaskReceipt("fixture", otherTask, "reclaim_expired")).toMatchObject({ ok: false });
});

it("requires finalized commitment and the recorded verdict arguments", async () => {
  const reasoningHashHex = "ab".repeat(32);
  const args = Buffer.from("015f" + reasoningHashHex, "hex");
  const read = receipt(program, task, "submit_verdict", null, args);
  const verdict = { approved: true, confidence: 95, reasoningHashHex };
  await expect(verifyFinalizedVerdictReceipt("fixture", task, verdict)).resolves.toEqual({ status: "verified", slot: 100 });
  expect(read).toHaveBeenCalledWith("fixture", { commitment: "finalized", maxSupportedTransactionVersion: 0 });
  await expect(verifyFinalizedVerdictReceipt("fixture", task, { ...verdict, confidence: 96 }))
    .resolves.toMatchObject({ status: "mismatch" });
  read.mockResolvedValueOnce(null);
  await expect(verifyFinalizedVerdictReceipt("fixture", task, verdict)).resolves.toMatchObject({ status: "unavailable" });
});

it("declines failed instructions", async () => {
  receipt(program, task, "submit_work", { InstructionError: [0, "InvalidArgument"] });
  expect(await verifyTaskReceipt("fixture", task, "submit_work")).toMatchObject({ ok: false });
});
