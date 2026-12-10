import type { TokenEvidence } from "@/lib/research-evidence";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 8 });
const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const day = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const daySeconds = 86_400;

export function TokenEvidencePanel({ evidence }: { evidence?: TokenEvidence }) {
  const history = evidence?.history;
  const holders = evidence?.holders;
  const prices = history?.days ?? [];
  const first = prices[0];
  const last = prices.at(-1);
  const peak = Math.max(...prices.map(price => price.closeUsd), 0);
  const change = first && last && prices.length > 1 ? (last.closeUsd / first.closeUsd - 1) * 100 : null;
  const chartDays = first && last
    ? Array.from({ length: (last.timestamp - first.timestamp) / daySeconds + 1 }, (_, i) => {
        const timestamp = first.timestamp + i * daySeconds;
        return { timestamp, close: prices.find(price => price.timestamp === timestamp)?.closeUsd };
      })
    : [];

  return (
    <div style={{ display: "grid", gap: 20, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", margin: "24px 0" }}>
      <section style={{ padding: 16, border: "1px solid var(--hairline)" }}>
        <h3>Daily closing price</h3>
        {history && first && last ? <>
          <p>{day.format(first.timestamp * 1000)} to {day.format(last.timestamp * 1000)} UTC · {prices.length} daily closes</p>
          {change !== null && <p><strong>{change > 0 ? "+" : ""}{percent.format(change)}%</strong> from first to last close shown</p>}
          <div aria-hidden="true" style={{ display: "flex", alignItems: "end", gap: 3, height: 112, borderBottom: "1px solid var(--hairline)", margin: "14px 0" }}>
            {chartDays.map(({ timestamp, close }) => (
              <div key={timestamp} title={close === undefined ? "No close returned" : `${day.format(timestamp * 1000)}: ${usd.format(close)}`}
                style={{ flex: 1, height: close === undefined ? 0 : `${Math.max(1, close / peak * 100)}%`, background: "var(--accent-strong)" }} />
            ))}
          </div>
          <p>Completed UTC days in the last 30 days, from the most liquid pool in CoinGecko’s OHLCV data.</p>
          <details>
            <summary>View daily price data</summary>
            <table style={{ width: "100%", textAlign: "left" }}>
              <thead><tr><th scope="col">Day (UTC)</th><th scope="col">Close (USD)</th></tr></thead>
              <tbody>{prices.map(price => <tr key={price.timestamp}>
                <td>{day.format(price.timestamp * 1000)}</td><td>{usd.format(price.closeUsd)}</td>
              </tr>)}</tbody>
            </table>
          </details>
          <p>Price data by <a href="https://www.coingecko.com">CoinGecko</a> · <a href={history.sourceUrl}>Token chart</a></p>
        </> : <p>Daily closes unavailable for this token.</p>}
      </section>
      <section style={{ padding: 16, border: "1px solid var(--hairline)" }}>
        <h3>Holder concentration</h3>
        {holders ? <>
          <p><strong>{percent.format(holders.sharePercent)}%</strong> of reported supply across the top {holders.entries.length} addresses returned</p>
          <meter aria-label="Share of supply held by reported top addresses (%)" min={0} max={100} value={Math.min(100, holders.sharePercent)} style={{ width: "100%" }} />
          <p>One address can represent a pool, exchange, or custodian.</p>
          <details>
            <summary>View holder breakdown</summary>
            <ol style={{ paddingLeft: 24 }}>{holders.entries.map(holder => <li key={holder.address}>
              <a href={`https://explorer.solana.com/address/${holder.address}`} title={holder.address}>
                {holder.label || `${holder.address.slice(0, 6)}…${holder.address.slice(-4)}`}
              </a>{" · "}{percent.format(holder.percentage)}%
            </li>)}</ol>
          </details>
          {holders.updatedAt && <p>Provider updated at {new Date(holders.updatedAt).toISOString()}.</p>}
          <p>Data provided by <a href="https://www.coingecko.com">CoinGecko</a> · <a href={holders.sourceUrl}>Token details</a></p>
        </> : <p>Holder distribution unavailable for this token.</p>}
      </section>
    </div>
  );
}
