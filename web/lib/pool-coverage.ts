export function summarizePoolReserves(pools: { address: string; reserveUsd: number | null }[]) {
  const known = new Map<string, number>();
  for (const { address, reserveUsd } of pools) {
    if (reserveUsd !== null && Number.isFinite(reserveUsd) && reserveUsd >= 0 && !known.has(address)) known.set(address, reserveUsd);
  }
  const reserves = [...known.values()];
  const total = reserves.reduce((sum, amount) => sum + amount, 0);
  return { counted: known.size, listed: new Set(pools.map(pool => pool.address)).size,
    reserveUsd: known.size && Number.isFinite(total) ? total : null,
    leadingSharePct: total > 0 && Number.isFinite(total) ? Math.max(...reserves) / total * 100 : null };
}
