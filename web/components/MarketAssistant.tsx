"use client";

import { useState } from "react";
import { ScoutEvidence, type ScoutEvidenceRow } from "./ScoutEvidence";

type Answer = { text: string; tool: string; router: string; href?: string; linkLabel?: string; rows?: ScoutEvidenceRow[] };
const prompts = ["Find newly launched Solana tokens with liquidity above $50,000", "Monitor WOJAK liquidity", "Compare SOL and WOJAK"];

export function MarketAssistant() {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<Array<{ question: string; answer: Answer }>>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function ask(value: string) {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/scout/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: value }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setHistory(previous => [{ question: value, answer: data }, ...previous].slice(0, 5));
      setQuestion("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to run research."); }
    finally { setPending(false); }
  }

  return <section className="app-card app-stack" id="assistant">
    <h2>Ask Rubric</h2>
    <div className="app-actions">{prompts.map(prompt => <button type="button" className="btn" key={prompt} disabled={pending} onClick={() => void ask(prompt)}>{prompt}</button>)}</div>
    <form className="app-stack" onSubmit={event => { event.preventDefault(); void ask(question); }}>
      <label>Market research question
        <input className="app-input" value={question} maxLength={500} onChange={event => setQuestion(event.target.value)} placeholder="Analyze holder concentration for a Solana mint" />
      </label>
      <button className="btn" type="submit" disabled={pending || question.trim().length < 4}>Run research</button>
    </form>
    {pending && <p role="status">Collecting evidence…</p>}
    {error && <p role="alert">{error}</p>}
    <div aria-live="polite">{history.map(({ question: asked, answer }, index) => <article className="app-card" key={`${asked}:${index}`}>
      <h3>{asked}</h3><p>{answer.text}</p><p className="label">{answer.tool} · {answer.router}</p>
      {answer.rows && <ScoutEvidence items={answer.rows} />}
      {answer.href && <a href={answer.href}>{answer.linkLabel ?? "Open in Rubric"}</a>}
    </article>)}</div>
  </section>;
}
