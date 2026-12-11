import { prisma } from "@/lib/db";
import { DEMO_MODE } from "@/lib/demo";

async function readStreamSnapshot() {
  const snapshot = DEMO_MODE ? null : await Promise.all([
    prisma.marketStreamHealth.findUnique({ where: { id: "coingecko" } }),
    prisma.marketStreamEvent.findMany({ orderBy: { receivedAt: "desc" }, take: 6 }),
  ]).catch(() => null);
  const [worker, events] = snapshot ?? [null, []];
  return { worker, events, now: Date.now(), available: Boolean(snapshot) };
}

export async function MarketStreamStatus() {
  const { worker, events, now, available } = await readStreamSnapshot();
  const recentHeartbeat = worker && now - worker.heartbeatAt.getTime() < 75_000;
  const recentEvent = worker?.lastProviderAt && now - worker.lastProviderAt.getTime() < 120_000;
  const streamLabel = !available ? "Status unavailable" : !worker ? "Awaiting the first worker report"
    : !recentHeartbeat ? "Worker heartbeat overdue"
    : worker.status === "partial" ? "Some subscriptions were declined"
    : worker.status === "receiving" && recentEvent ? "Receiving CoinGecko WebSocket events"
    : worker.status === "receiving" ? "Connected · waiting for a recent event"
    : worker.status.replaceAll("_", " ");
  return <section className="app-card" aria-labelledby="scout-stream">
    <h2 id="scout-stream">CoinGecko WebSocket</h2>
    <p>{streamLabel}. Scheduled REST observation and settlement policy checks run independently.</p>
    {worker && <p>Worker heartbeat <time dateTime={worker.heartbeatAt.toISOString()}>{worker.heartbeatAt.toISOString()}</time>
      {" · "}{worker.subscriptions} requested channels · {worker.dropped} buffered samples dropped in this worker session.</p>}
    {events.length > 0 && <details><summary>Recent retained provider events</summary>
      <ul>{events.map(event => <li key={event.id}>
        <time dateTime={event.providerAt.toISOString()}>{event.providerAt.toISOString()}</time> · {event.channel}
        {" · "}<code className="data data--long">{event.subject}</code>
        {" · "}<a href={"https://www.geckoterminal.com/solana/" +
          (event.channel === "trade" || event.channel === "candle" ? "pools/" : "tokens/") + event.subject}>CoinGecko evidence</a>
        {now - event.providerAt.getTime() >= 120_000 && " · Historical"}
      </li>)}</ul>
    </details>}
  </section>;
}
