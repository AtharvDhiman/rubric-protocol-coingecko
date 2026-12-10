import {
  coinGeckoAddressesFromClauses,
  marketUsd,
  type CoinGeckoSolanaSnapshot,
} from "@/lib/coingecko-market";

export function MarketVerdictEvidence({
  clauses,
  rulings,
  snapshots,
  held,
}: {
  clauses: string[];
  rulings: Array<{ index: number; passed: boolean; reason: string }>;
  snapshots: CoinGeckoSolanaSnapshot[];
  held: boolean;
}) {
  return (
    <section aria-labelledby="market-verdict-evidence" className="market-verdict-evidence">
      <h2 id="market-verdict-evidence">Market evidence used in this ruling</h2>
      <p>Data by <a href="https://www.coingecko.com/en/api/">CoinGecko API</a>.</p>
      {clauses.map((clause, index) => {
        const mints = coinGeckoAddressesFromClauses([clause]);
        const evidence = snapshots.filter(snapshot => mints.includes(snapshot.address));
        if (evidence.length === 0) return null;

        const ruling = rulings.find(item => item.index === index);
        const status = held || !ruling ? "Held" : ruling.passed ? "Pass" : "Fail";
        return (
          <section key={index}>
            <h3>Clause {index + 1} · {status}</h3>
            <p>{clause}</p>
            {ruling && <p>{ruling.reason}</p>}
            {evidence.map(snapshot => (
              <div key={snapshot.address} className="market-verdict-snapshot">
                <p>
                  <a href={snapshot.sourceUrl}>Token source</a>{" "}
                  <code>{snapshot.address}</code>
                </p>
                <p>Fetched <time dateTime={snapshot.fetchedAt}>{snapshot.fetchedAt}</time></p>
                <dl>
                  <div><dt>Price (USD)</dt><dd>{marketUsd(snapshot.priceUsd)}</dd></div>
                  <div><dt>24h volume (USD)</dt><dd>{marketUsd(snapshot.volume24hUsd)}</dd></div>
                  <div><dt>Market cap (USD)</dt><dd>{marketUsd(snapshot.marketCapUsd)}</dd></div>
                  <div><dt>FDV (USD)</dt><dd>{marketUsd(snapshot.fdvUsd)}</dd></div>
                </dl>
              </div>
            ))}
          </section>
        );
      })}
    </section>
  );
}
