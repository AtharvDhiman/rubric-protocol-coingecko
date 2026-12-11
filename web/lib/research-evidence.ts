export type PriceDay = { timestamp: number; closeUsd: number; volumeUsd?: number };
export type HolderShare = { address: string; label: string | null; percentage: number };
export type TokenEvidence = {
  history: {
    days: PriceDay[];
    sourceUrl: string;
    poolAddress?: string;
    sourcePlan?: "pro" | "demo";
    endpoint?: string;
  } | null;
  holders: {
    entries: HolderShare[];
    sharePercent: number;
    updatedAt: string | null;
    sourceUrl: string;
  } | null;
};
