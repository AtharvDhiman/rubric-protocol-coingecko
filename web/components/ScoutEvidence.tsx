import type { PoolObservation, riskAssessment } from "@/lib/market-scout";
import type { MarketSignal } from "@/lib/market-signals";
import { marketRiskIndicators } from "@/lib/market-risk";
import { MarketRiskIntelligence } from "./MarketRiskIntelligence";
export type ScoutEvidenceRow = {
  pool: PoolObservation;
  risk: ReturnType<typeof riskAssessment>;
  alerts: string[];
  signals?: MarketSignal[];
  ranking: number;
  match: boolean;
};
const usd = (value: number | null) => value === null ? "Unavailable" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 5 }).format(value);

export function ScoutEvidence({ items }: { items: ScoutEvidenceRow[] }) {
  if (items.length === 0) return <p>No market observations match this view yet.</p>;
  return <div className="app-stack">
    {items.map(({ pool, risk, alerts, signals, ranking, match }) => <details className="app-card" key={`${pool.mint}:${pool.observedAt}`}>
      <summary><strong>{pool.name}</strong> · {pool.discovery} · {risk.score === null ? "Risk unscored" : `Risk ${risk.score}/100`} · {risk.coverage}% coverage</summary>
      <p className="data data--long">{pool.mint}</p>
      <dl className="scout-metrics">
        <div><dt>Pool reserve</dt><dd>{usd(pool.liquidity)}</dd></div>
        <div><dt>24h pool volume</dt><dd>{usd(pool.volume)}</dd></div>
        <div><dt>Market cap</dt><dd>{usd(pool.marketCap)}</dd></div>
        <div><dt>FDV</dt><dd>{usd(pool.fdv)}</dd></div>
        <div><dt>24h trades</dt><dd>{pool.transactions24h ?? "Unavailable"}</dd></div>
        <div><dt>Top addresses’ supply share</dt><dd>{pool.topHolderShare === null ? "Unavailable" : `${pool.topHolderShare.toFixed(2)}%`}</dd></div>
      </dl>
      <p>{risk.classification} · {risk.quality} input coverage · rank {ranking} · {match ? "Matches filters" : "Outside filters"}</p>
      <p>Rank uses log-scaled pool reserve, USD volume and transaction count. Risk factors are weighted heuristics.</p>
      <ul>{risk.factors.map(factor => <li key={factor.factor}>{factor.score === null ? "Unavailable" : `${factor.score}/100`} · {factor.explanation}</li>)}</ul>
      {signals?.length ? <details><summary>Matched monitoring conditions</summary>
        <ul>{signals.map(signal => <li key={signal.code}>{signal.label}
          {signal.value !== null && <> · {signal.value.toLocaleString("en-US", { maximumFractionDigits: 2 })}{signal.unit}</>}
          {signal.threshold !== null && <> · threshold {signal.threshold}{signal.unit}</>}
          {signal.baselineAt && <> · compared with <time dateTime={signal.baselineAt}>{signal.baselineAt}</time></>}
        </li>)}</ul>
      </details> : alerts.length > 0 && <p>{alerts.join(" · ")}</p>}
      <MarketRiskIntelligence indicators={marketRiskIndicators({
        source: pool.endpoint, observedAt: pool.observedAt, liquidity: pool.liquidity, volume: pool.volume,
        prices: [], leadingShare: pool.poolCoverage?.leadingSharePct ?? null,
        measuredPools: pool.poolCoverage?.counted ?? 0, listedPools: pool.poolCoverage?.listed ?? 0, days: [],
      }, Date.parse(pool.observedAt)).filter(item => item.id === "turnover" || item.id === "largest-pool")} />
      <p>{pool.sourceDelivery === "cached-rest" ? "Cached REST observation"
        : pool.sourceDelivery === "shared-rest" ? "Shared REST observation" : "CoinGecko REST observation"}{" · "}
        <time dateTime={pool.observedAt}>{pool.observedAt}</time> · <a href={pool.sourceUrl}>CoinGecko pool</a>
        {pool.authoritySource && <> · <a href={pool.authoritySource}>Solana mint</a></>}
      </p>
    </details>)}
  </div>;
}
