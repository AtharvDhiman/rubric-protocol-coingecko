import "server-only";

import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";

const mainnetRpc = "https://api.mainnet-beta.solana.com";

export async function readMintAuthorities(mint: string) {
  const sourceUrl = `https://explorer.solana.com/address/${mint}`;
  try {
    const response = await fetch(process.env.SOLANA_RESEARCH_RPC_URL || mainnetRpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [mint, { encoding: "jsonParsed", commitment: "finalized" }],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) return null;

    const { result } = await response.json();
    const account = result?.value;
    const parsed = account?.data?.parsed;
    const info = parsed?.info;
    const validAuthority = (authority: unknown) => authority === null || typeof authority === "string";
    if (
      !account ||
      ![TOKEN_PROGRAM_ID.toBase58(), TOKEN_2022_PROGRAM_ID.toBase58()].includes(account.owner) ||
      parsed?.type !== "mint" ||
      !Number.isSafeInteger(result?.context?.slot) ||
      !info ||
      !validAuthority(info.mintAuthority) ||
      !validAuthority(info.freezeAuthority)
    ) return null;

    return {
      mintAuthority: info.mintAuthority as string | null,
      freezeAuthority: info.freezeAuthority as string | null,
      slot: result.context.slot as number,
      sourceUrl,
      observedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
