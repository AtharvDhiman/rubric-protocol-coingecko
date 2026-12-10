import { readBackgroundMonitor } from "@/lib/server/background-monitor";

const outcomes: Record<string, string> = {
  idle: "No eligible submissions",
  verifier_unavailable: "Retries paused while the verifier is unavailable",
  settled: "Escrow settlement confirmed",
  human_review: "Routed to human review",
  skipped: "Submission already being handled",
  reconciled: "Updated task to match its on-chain state",
  retry_pending: "Submission still pending",
  retry_failed: "The retry could not complete",
};

const healthLabels: Record<string, string> = {
  ok: "Healthy",
  low: "Low SOL balance",
  critical: "Insufficient SOL for settlement",
  empty: "Verifier wallet empty",
  mismatch: "Verifier key differs from Solana configuration",
  misconfigured: "Verifier misconfigured",
  unreadable: "Solana RPC unavailable",
};

export async function BackgroundMonitorStatus() {
  const monitor = await readBackgroundMonitor();
  const latest = "latest" in monitor ? monitor.latest : null;

  return (
    <section aria-labelledby="background-monitor" className="app-card app-card--tint app-card-block">
      <h2 id="background-monitor" className="label label-11" style={{ color: "var(--text)" }}>
        Autonomous background monitoring
      </h2>
      <p style={{ margin: "8px 0 0" }}>
        The daily check monitors the Solana verifier and can retry one eligible submission without a browser open.
      </p>
      {latest ? (
        <>
          {monitor.status === "overdue" && (
            <p role="status" style={{ color: "var(--warning)" }}>The scheduled check is overdue.</p>
          )}
          <dl style={{ margin: "14px 0 0", display: "flex", flexWrap: "wrap", gap: "14px 32px" }}>
            <div>
              <dt className="label">Last completed check</dt>
              <dd className="data" style={{ margin: "4px 0 0" }}>
                <time dateTime={latest.checkedAt.toISOString()}>
                  {latest.checkedAt.toISOString().slice(0, 16).replace("T", " ")} UTC
                </time>
              </dd>
            </div>
            <div>
              <dt className="label">Verifier health</dt>
              <dd className="data" style={{ margin: "4px 0 0" }}>{healthLabels[latest.verifierLevel] ?? latest.verifierLevel}</dd>
            </div>
            <div>
              <dt className="label">Eligible at last check</dt>
              <dd className="data" style={{ margin: "4px 0 0" }}>{latest.eligible}</dd>
            </div>
          </dl>
          <p style={{ margin: "12px 0 0" }}>{outcomes[latest.outcome] ?? "Check completed"}</p>
        </>
      ) : (
        <p style={{ margin: "12px 0 0", color: "var(--text-muted)" }}>
          {monitor.status === "waiting" ? "Waiting for the first scheduled check."
            : monitor.status === "disabled" ? "Monitoring is disabled on this deployment."
            : "The last check could not be loaded."}
        </p>
      )}
    </section>
  );
}
