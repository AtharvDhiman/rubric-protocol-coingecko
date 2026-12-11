import { z } from "./browser-zod";
import { hashVerdictHex } from "./hash";
import { scoutConfigSchema, SOL_MINT_PATTERN } from "./market-scout";

export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read") }).strict(),
  z.object({ action: z.literal("configure"), config: scoutConfigSchema }).strict(),
  z.object({ action: z.literal("run") }).strict(),
  z.object({ action: z.literal("archive") }).strict(),
  z.object({ action: z.literal("telegram_start") }).strict(),
  z.object({ action: z.literal("telegram_confirm"), claimId: z.string().uuid() }).strict(),
  z.object({ action: z.literal("telegram_preferences"), highOnly: z.boolean(),
    cooldownMinutes: z.number().int().min(5).max(1440) }).strict(),
  z.object({ action: z.literal("telegram_disconnect") }).strict(),
  z.object({ action: z.literal("run_public") }).strict(),
  z.object({ action: z.literal("check_provider") }).strict(),
  z.object({ action: z.literal("acknowledge"), notificationId: z.string().regex(/^c[a-z0-9]{15,39}$/) }).strict(),
]);
export type ScoutCommand = z.infer<typeof commandSchema>;
export const signedCommandSchema = z.object({
  wallet: z.string().regex(SOL_MINT_PATTERN),
  nonce: z.string().uuid(),
  issuedAt: z.string().datetime(),
  command: commandSchema,
  signature: z.string().min(80).max(90),
}).strict();

export function scoutCommandMessage(wallet: string, nonce: string, issuedAt: string, origin: string, command: ScoutCommand) {
  return new TextEncoder().encode(`Rubric Market Scout read-only request\nWallet: ${wallet}\nOrigin: ${origin}\nAction: ${command.action}\nNonce: ${nonce}\nIssued at: ${issuedAt}\nRequest SHA-256: ${hashVerdictHex(command)}`);
}
