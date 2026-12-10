import type { AgentReview } from "@/lib/agent-verification";

const agreementLabel: Record<AgentReview["agreement"], string> = {
  agreed: "Agents agreed on every clause",
  disagreed: "Agents disagreed",
  needs_review: "Agents requested human review",
  unavailable: "Agent verification unavailable",
};

export function AgentReviews({ review }: { review: AgentReview }) {
  return (
    <section aria-labelledby="agent-reviews" className="market-verdict-evidence">
      <h2 id="agent-reviews">Multi-agent verification</h2>
      <p>{agreementLabel[review.agreement]}. Both checks use the same CoinGecko snapshot and sealed rubric.</p>
      {review.agents.map((agent) => (
        <details key={agent.role} className="market-verdict-snapshot">
          <summary>
            {agent.role === "judge" ? "Rubric judge" : "Market evidence auditor"} ·{" "}
            {agent.outcome === "needs_manual_review" ? "Held" : agent.outcome === "approved" ? "Approved" : "Rejected"} ·{" "}
            <span className="data">{agent.confidence}%</span>
          </summary>
          <p className="data">{agent.model}</p>
          <p>{agent.summary}</p>
          {agent.clauses.length > 0 && (
            <ul style={{ paddingInlineStart: 20 }}>
              {agent.clauses.map((clause) => (
                <li key={clause.index}>
                  Clause {clause.index + 1} · {clause.passed ? "Pass" : "Fail"} · {clause.reason}
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}
    </section>
  );
}
