import { afterEach, expect, it, vi } from "vitest";
import { Connection, Keypair, TransactionInstruction, TransactionMessage } from "@solana/web3.js";
import { loadIdl, verifyTaskReceipt } from "./program";

const program = Keypair.generate().publicKey;
const task = Keypair.generate().publicKey;
const signer = Keypair.generate().publicKey;
const otherTask = Keypair.generate().publicKey;
const otherProgram = Keypair.generate().publicKey;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function receipt(programId = program, taskAddress = task, instruction = "submit_work", err: unknown = null) {
  vi.stubEnv("NEXT_PUBLIC_PROGRAM_ID", program.toBase58());
  const idl = loadIdl().instructions.find(item => item.name === instruction)!;
  const ix = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: signer, isSigner: true, isWritable: true },
      { pubkey: taskAddress, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(idl.discriminator),
  });
  const message = new TransactionMessage({ payerKey: signer, recentBlockhash: otherTask.toBase58(), instructions: [ix] });
  vi.spyOn(Connection.prototype, "getTransaction").mockResolvedValue({
    meta: { err }, transaction: { message: message.compileToV0Message() },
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

it("declines failed instructions", async () => {
  receipt(program, task, "submit_work", { InstructionError: [0, "InvalidArgument"] });
  expect(await verifyTaskReceipt("fixture", task, "submit_work")).toMatchObject({ ok: false });
});
