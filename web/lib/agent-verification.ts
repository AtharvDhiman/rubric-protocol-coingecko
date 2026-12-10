import type { VerdictResult } from "./verifier";

export type AgentReview = {
  agreement: "agreed" | "disagreed" | "needs_review" | "unavailable";
  agents: Array<VerdictResult["published"] & { role: "judge" | "market-auditor" }>;
};

export function combineAgentReviews(primary: VerdictResult, auditor: VerdictResult) {
  // The underlying verifier already checks schema, clause indices, and confidence.
  // Compare each clause as well as the overall answer: two rejections can fail
  // different clauses and must not be published as agreement.
  const judgeHeld = [primary, auditor].some((result) => result.holdKind === "judgement");
  const unavailable = [primary, auditor].some((result) => result.holdKind === "operational");
  const auditorClauses = new Map(auditor.clauses.map(({ index, passed }) => [index, passed]));
  const bothDecided = primary.outcome !== "needs_manual_review" && auditor.outcome !== "needs_manual_review";
  const agree = bothDecided && primary.outcome === auditor.outcome &&
    primary.clauses.length === auditor.clauses.length &&
    primary.clauses.every(({ index, passed }) => auditorClauses.get(index) === passed);
  const confidence = Math.min(primary.confidence, auditor.confidence);
  const agreement: AgentReview["agreement"] = agree ? "agreed"
    : bothDecided ? "disagreed"
    : judgeHeld ? "needs_review"
    : unavailable ? "unavailable" : "needs_review";
  const agentReview: AgentReview = {
    agreement,
    agents: [
      { ...primary.published, role: "judge" },
      { ...auditor.published, role: "market-auditor" },
    ],
  };

  if (agree) {
    return {
      verdict: {
        ...primary,
        confidence,
        published: { ...primary.published, confidence },
      },
      agentReview,
    };
  }

  const heldReason = agreement === "disagreed"
    ? "The two agents disagreed on at least one sealed clause. A human review is required."
    : agreement === "unavailable"
      ? "One or more verification agents were unavailable. Verification can be retried."
      : "One or more verification agents could not reach a confident ruling. A human review is required.";
  const verdict: VerdictResult = {
    ...primary,
    outcome: "needs_manual_review",
    approved: false,
    confidence,
    heldReason,
    holdKind: agreement === "unavailable" ? "operational" : "judgement",
    published: {
      ...primary.published,
      outcome: "needs_manual_review",
      approved: false,
      confidence,
      summary: heldReason,
    },
  };
  return { verdict, agentReview };
}
