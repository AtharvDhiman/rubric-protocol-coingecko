import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";
import { scoutCommandMessage } from "../lib/scout-command.ts";

const app = new URL(process.env.APP_URL ?? "https://rubric-protocol-coingecko.vercel.app");
const file = process.env.SIGNER_KEYPAIR_PATH;
if (!file || app.protocol !== "https:") throw new Error("Set SIGNER_KEYPAIR_PATH and an HTTPS app origin.");
const bytes = Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8")));
const signer = Keypair.fromSecretKey(bytes);
const wallet = signer.publicKey.toBase58();
const nonce = randomUUID();
const issuedAt = new Date().toISOString();
const checkProvider = process.argv.includes("--check-provider");
const command = { action: checkProvider ? "check_provider" : "run_public" };
const signature = bs58.encode(ed25519.sign(scoutCommandMessage(wallet, nonce, issuedAt, app.origin, command), bytes.slice(0, 32)));
const result = await fetch(new URL("/api/scout/command", app), {
  method: "POST",
  redirect: "error",
  headers: { "content-type": "application/json", origin: app.origin },
  body: JSON.stringify({ wallet, nonce, issuedAt, command, signature }),
});
const response = await result.json();
console.log(JSON.stringify({ status: result.status, ...response }, null, 2));
if (!result.ok || (!checkProvider && response.run?.status !== "succeeded")) process.exitCode = 1;
