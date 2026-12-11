import { defaultScoutSettings, type MonitoringFocus, type ScoutSettings } from "./market-scout";

export const scoutTemplates: Record<MonitoringFocus, {
  label: string; description: string; intervalMinutes: number; settings?: Partial<ScoutSettings>;
}> = {
  emerging: { label: "Emerging tokens", description: "New pools up to seven days old with at least $50,000 in reported reserve.",
    intervalMinutes: 120, settings: { minLiquidity: 50_000, maxPoolAgeDays: 7 } },
  liquidity: { label: "Liquidity deterioration", description: "A reserve drop of at least 20% against the previous observation of the same pool.",
    intervalMinutes: 60, settings: { liquidityDropPct: 20 } },
  volume: { label: "Unusual volume", description: "Reported 24-hour volume doubles against the previous observation of the same pool.",
    intervalMinutes: 60 },
  price: { label: "Price movement", description: "The reported pool's absolute 24-hour USD price move reaches 20%.",
    intervalMinutes: 60, settings: { priceMovePct: 20 } },
  holders: { label: "Holder concentration", description: "The reported top holders account for at least 50% of supply.",
    intervalMinutes: 120 },
  pool_concentration: { label: "Pool concentration changes", description: "The largest pool's share of reported reserve moves by at least 10 points across the same observed pools.",
    intervalMinutes: 120, settings: { poolShareChangePoints: 10 } },
  risk: { label: "Risk changes", description: "The heuristic risk score moves by at least 15 points on comparable inputs.",
    intervalMinutes: 60 },
  verification: { label: "Market-backed work", description: "Observe the chosen token, then review a separate sealed escrow policy when funding work.",
    intervalMinutes: 120 },
};

export function monitoringSettings(focus: MonitoringFocus, minimumUsd?: number): ScoutSettings {
  return { ...defaultScoutSettings, ...scoutTemplates[focus].settings, monitoringFocus: focus,
    ...(focus === "emerging" && minimumUsd !== undefined ? { minLiquidity: minimumUsd } : {}) };
}

export function monitoringLink(focus: MonitoringFocus, options: { mint?: string; minimumUsd?: number } = {}) {
  const query = new URLSearchParams({ template: focus });
  if (options.mint) query.set("watch", options.mint);
  if (options.minimumUsd !== undefined) query.set("minimum", String(options.minimumUsd));
  return `/agents?${query}#monitoring-controls`;
}
