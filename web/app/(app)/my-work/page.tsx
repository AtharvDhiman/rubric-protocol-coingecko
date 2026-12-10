"use client";

/**
 * /my-work — every matter the connected wallet has posted or worked on.
 *
 * Filtered client-side by the connected address rather than server-side, because
 * there is no login: the wallet IS the identity, and it only exists in the
 * browser. No signature is required to read a public ledger.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { MetaRow } from "@/components/MetaRow";
import { Stamp, stampForState } from "@/components/Stamp";
import { formatUsdc } from "@/lib/solana";
import { formatRecordNumber } from "@/lib/task-id";

interface Row {
  id: string;
  onchainTaskId: string;
  title: string;
  clauseCount: number;
  bountyAmount: string;
  state: string;
  creatorAddress: string;
  /** Whether a REFUNDED task was refunded by the judge rejecting it (lib/outcome.ts). */
  ruledRefund?: boolean;
}

export default function MyWorkPage() {
  const { publicKey, connected } = useWallet();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/tasks?perPage=50");
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error ?? "failed");
        if (!cancelled) setRows(body.tasks as Row[]);
      } catch (error) {
        console.error("[my-work] load failed:", error);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const address = publicKey?.toBase58();
  const mine = rows?.filter((r) => r.creatorAddress === address) ?? [];

  return (
    <article>
      <header className="app-intro">
        <h1 className="page-title">My work</h1>
        <p className="page-lede">Matters posted by the connected wallet.</p>
      </header>

      <section className="app-card app-ledger app-ledger--work" aria-label="Your matters">
        {!connected && (
          <p className="app-small-note">
            Connect a wallet to see your matters.
          </p>
        )}

        {connected && failed && (
          <p className="app-small-note">
            The record store is unavailable. The chain is unaffected.
          </p>
        )}

        {connected && !failed && rows === null && (
          <p className="app-small-note" role="status">
            Loading…
          </p>
        )}

        {connected && rows !== null && mine.length === 0 && (
          <p className="app-small-note">
            Nothing yet.{" "}
            <Link href="/create" style={{ color: "var(--accent)" }}>
              Draft a rubric
            </Link>
            .
          </p>
        )}

        {mine.length > 0 && (
          <div className="label app-ledger-head">
            <span>Nº</span><span>MATTER</span><span>BOUNTY</span><span>STATUS</span>
          </div>
        )}
        {mine.map((row) => (
          <Link key={row.id} href={`/task/${row.id}`} className="record-row">
            <span
              className="data"
              style={{ color: "var(--accent)" }}
            >
              {formatRecordNumber(row.onchainTaskId)}
            </span>
            <span>{row.title}</span>
            <span className="data" data-label="Bounty (USDC)">
              {formatUsdc(row.bountyAmount)}
            </span>
            <span data-label="Status">
              <Stamp variant={stampForState(row.state, row.ruledRefund)} small />
            </span>
          </Link>
        ))}
      </section>

      <MetaRow footnote="Your wallet is your identity here." record="RECORD · MY WORK" />
    </article>
  );
}
