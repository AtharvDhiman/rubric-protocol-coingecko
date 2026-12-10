export const COINGECKO_API_URL = "https://www.coingecko.com/en/api/";
export const OBSERVED_VOLUME = 14_202.78;
export const VOLUME_SCALE = 25_000;

// These are historical, finalized cases from the public Long Tail Devnet deployment.
const DEMO_TASKS = "https://rubric-protocol-coingecko.vercel.app/task";

export const MARKET_DEMO_CASES = [
  {
    id: "payout",
    floor: 10_000,
    state: "Payout finalized",
    result: "Worker paid",
    transfer: "Paid to worker",
    amount: "0.98 test USDC",
    slot: "531,441,112",
    stamp: "05:41 UTC",
    taskUrl: `${DEMO_TASKS}/cmxh4qfg7000008ie0jct1bdj`,
    txUrl: "https://explorer.solana.com/tx/3foK8cZfZjneri7WBHdXceQyhULp7Vb6ejScen1DPvgaFZVhdhdZvR73u3eySrUuxbSXvUASr1s6J8k2Yoi1qbcs?cluster=devnet",
    reasoningHash: "ad0faa69edabab6ecb614b4382919037a90c517d76afe64e4d220f4501894fd6",
  },
  {
    id: "refund",
    floor: 20_000,
    state: "Refund finalized",
    result: "Poster refunded",
    transfer: "Returned to poster",
    amount: "1.00 test USDC",
    slot: "531,441,224",
    stamp: "05:42 UTC",
    taskUrl: `${DEMO_TASKS}/cmxh4r2c7000108ieb4qv8n1c`,
    txUrl: "https://explorer.solana.com/tx/roZjGWVbwGWAc3veBvuyeXqtZa7AetT8jU7G6bpHmCCe9TS8kAcp6Sju4KBHT3rGVZ2iuz4GvThNdR4BufcC96Q?cluster=devnet",
    reasoningHash: "407e182e579686d3e6cd5ffcef4f78cd936eea3b2766196715708e0e9c794923",
  },
] as const;

export function formatVolume(amount: number) {
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}
