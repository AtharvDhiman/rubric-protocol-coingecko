import type { RiskIndicator } from "@/lib/market-risk";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function MarketRiskIntelligence({ indicators }: { indicators: RiskIndicator[] }) {
  if (!indicators.length) return null;
  return <section className="app-card" aria-label="Market Risk Intelligence">
    <h3>Market Risk Intelligence</h3>
    <p>These signals flag conditions for investigation. CoinGecko observations cover the pools and inputs it returned.</p>
    {indicators.map(item => <details key={item.id}>
      <summary><strong>{item.label}</strong>{" · "}
        {item.value === null ? "Unavailable" : number.format(item.value) + item.unit}
        {item.severity === "elevated" && " · Elevated"}</summary>
      <p>{item.methodology} Comparison threshold {item.threshold}{item.unit}. {item.coverage}.</p>
      <p>{item.limitation}</p>
      <p><time dateTime={item.observedAt}>{item.observedAt}</time>
        {" · "}<a href={item.source}>CoinGecko endpoint</a></p>
    </details>)}
  </section>;
}
