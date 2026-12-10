import { NextResponse } from "next/server";
import { z } from "zod";
import { coinGeckoRequest } from "@/lib/server/coingecko-client";
import { isSolanaAddress } from "@/lib/server/market-pools";
import { replayDailyCloses, UTC_DAY } from "@/lib/market-replay";

const query = z.object({
  mint: z.string().refine(isSolanaAddress), days: z.coerce.number().int().min(1).max(90),
  threshold: z.coerce.number().finite().positive().max(1e12), through: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const data = query.safeParse(Object.fromEntries(params));
  if (!data.success) return NextResponse.json({ error: "Enter a Solana mint, 1–90 days and a positive USD close threshold." }, { status: 400 });
  const { mint, days, threshold, through } = data.data;
  const today = Math.floor(Date.now() / 1000 / UTC_DAY) * UTC_DAY;
  const end = through ? Date.parse(through + "T00:00:00.000Z") / 1000 + UTC_DAY : today;
  if (!Number.isFinite(end) || end <= 0 || end > today || (through && new Date((end - UTC_DAY) * 1000).toISOString().slice(0, 10) !== through)) {
    return NextResponse.json({ error: "Select a valid UTC end date through yesterday." }, { status: 400 });
  }
  try {
    const limit = days <= 7 ? 7 : days <= 30 ? 30 : 90;
    const path = `/onchain/networks/solana/tokens/${mint}/ohlcv/day?limit=${limit}&currency=usd&before_timestamp=${end - 1}`;
    const observation = await coinGeckoRequest(path, "ohlcv", 900_000);
    const payload = observation.data as { data?: { attributes?: { ohlcv_list?: unknown } } };
    if (!Array.isArray(payload?.data?.attributes?.ohlcv_list)) return NextResponse.json({ error: "CoinGecko returned an incomplete daily candle response." }, { status: 502 });
    const report = replayDailyCloses(payload.data.attributes.ohlcv_list, end, days, threshold);
    return NextResponse.json({ ...report, mint, threshold, days, through: new Date((end - UTC_DAY) * 1000).toISOString().slice(0, 10),
      source: "CoinGecko Onchain OHLCV", endpoint: observation.endpoint, retrievedAt: observation.retrievedAt });
  } catch { return NextResponse.json({ error: "Historical CoinGecko data is unavailable for this request." }, { status: 503 }); }
}
