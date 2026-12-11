"use client";

import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import bs58 from "bs58";
import { defaultScoutSettings, scoutConfigSchema, scoutSourceFailures, type ScoutSettings } from "@/lib/market-scout";
import { scoutCommandMessage, type ScoutCommand } from "@/lib/scout-command";

type Agent = { paused: boolean; watchlist: string[]; intervalDays: number; notificationsEnabled?: boolean; settings: ScoutSettings; lastRunAt?: string; nextRunAt?: string;
  runs?: { id: string; status: string; startedAt: string; errorCode: string | null; report?: unknown; snapshots: { mint: string; alerts: string[] }[] }[] };

export function ScoutControls() {
  const { publicKey } = useWallet();
  return <ScoutControlForm key={publicKey?.toBase58() ?? "disconnected"} />;
}

type Notification = { id: string; message: string; taskId: string | null; createdAt: string; readAt: string | null };

function ScoutControlForm() {
  const { publicKey, signMessage } = useWallet();
  const [watch, setWatch] = useState("");
  const [interval, setIntervalDays] = useState(1);
  const [paused, setPaused] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [settings, setSettings] = useState(JSON.stringify(defaultScoutSettings, null, 2));
  const [agent, setAgent] = useState<Agent | null>(null);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(command: ScoutCommand) {
    if (!publicKey || !signMessage) return;
    setBusy(true);
    setInfo("");
    try {
      const wallet = publicKey.toBase58();
      const nonce = crypto.randomUUID();
      const issuedAt = new Date().toISOString();
      const signed = await signMessage(scoutCommandMessage(wallet, nonce, issuedAt, window.location.origin, command));
      const response = await fetch("/api/scout/command", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet, nonce, issuedAt, command, signature: bs58.encode(signed) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (command.action === "acknowledge") {
        setNotifications(previous => previous.map(event => event.id === command.notificationId ? { ...event, readAt: result.readAt } : event));
        return;
      }
      if (command.action === "read") setNotifications(result.notifications ?? []);
      if (command.action === "run") {
        setInfo(`Run status: ${result.status}.${result.sourceFailures ? ` ${result.sourceFailures} market sources unavailable.` : ""} Load settings and history to see the evidence and alerts.`);
        return;
      }
      if (!result.agent) {
        setAgent(null);
        setInfo("No saved watchlist for this wallet yet.");
        return;
      }
      setAgent(result.agent);
      setWatch(result.agent.watchlist.join("\n"));
      setIntervalDays(result.agent.intervalDays);
      setPaused(result.agent.paused);
      setNotificationsEnabled(result.agent.notificationsEnabled ?? true);
      setSettings(JSON.stringify(result.agent.settings, null, 2));
      setInfo(command.action === "configure" ? "Monitoring settings saved." : "Monitoring settings loaded.");
    } catch (error) {
      setInfo(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    try {
      const config = scoutConfigSchema.parse({
        watchlist: watch.split(/[\s,]+/).filter(Boolean), intervalDays: interval, paused,
        settings: JSON.parse(settings), notificationsEnabled,
      });
      void send({ action: "configure", config });
    } catch { setInfo("Use up to four Solana mints, an interval between 1 and 30 days, and valid filter settings."); }
  }

  return <section className="app-card" aria-labelledby="monitoring-controls">
    <h2 id="monitoring-controls">Your watchlist</h2>
    {!publicKey || !signMessage ? <p>Connect a wallet with message-signing support to save or run a watchlist.</p> : <>
      <p>Wallet signatures authorize research and configuration for your wallet.</p>
      <div className="app-stack">
        <label>Solana token mints
          <textarea className="app-input" rows={4} value={watch} onChange={event => setWatch(event.target.value)} placeholder="One mint per line" />
        </label>
        <label>Run interval in days
          <input className="app-input" type="number" min="1" max="30" value={interval} onChange={event => setIntervalDays(event.target.valueAsNumber)} />
        </label>
        <label><input type="checkbox" checked={paused} onChange={event => setPaused(event.target.checked)} /> Pause scheduled runs</label>
        <label><input type="checkbox" checked={notificationsEnabled} onChange={event => setNotificationsEnabled(event.target.checked)} /> Send market and run alerts to my Rubric inbox</label>
        <details><summary>Discovery filters and risk weights</summary>
          <label>JSON configuration<textarea className="app-input" rows={13} spellCheck={false} value={settings} onChange={event => setSettings(event.target.value)} /></label>
        </details>
        <div className="app-actions">
          <button className="btn" onClick={save} disabled={busy}>Sign and save</button>{" "}
          <button className="btn" onClick={() => void send({ action: "read" })} disabled={busy}>Load settings and history</button>{" "}
          <button className="btn" onClick={() => void send({ action: "run" })} disabled={busy}>Run agent now</button>
        </div>
      </div>
      {busy && <p role="status">Waiting for the signed request to finish…</p>}
    </>}
    {info && <p role="status">{info}</p>}
    {notifications.length > 0 && <section aria-labelledby="scout-inbox">
      <h3 id="scout-inbox">Inbox · {notifications.filter(event => !event.readAt).length} unread in this view</h3>
      <ul>{notifications.map(event => <li key={event.id}>
        <time dateTime={event.createdAt}>{event.createdAt}</time>{" · "}{event.message}{" "}
        {event.taskId && <a href={`/task/${event.taskId}`}>Open receipt</a>}{" "}
        {!event.readAt && <button type="button" className="btn" disabled={busy}
          onClick={() => void send({ action: "acknowledge", notificationId: event.id })}>Mark read</button>}
      </li>)}</ul>
    </section>}
    {agent && <>
      <p>Last run {agent.lastRunAt ?? "Pending"} · Next eligible {agent.paused ? "Paused" : agent.nextRunAt}</p>
      {agent.runs?.map(run => <details key={run.id}>
        <summary>{run.startedAt} · {run.status}</summary>
        {run.errorCode && <p>{run.errorCode}</p>}
          {scoutSourceFailures(run.report) > 0 && <p>{scoutSourceFailures(run.report)} market sources unavailable</p>}
        {run.snapshots.map(row => <p key={row.mint}>{row.mint}{row.alerts.length > 0 ? ` · ${row.alerts.join(", ")}` : ""}</p>)}
      </details>)}
    </>}
  </section>;
}
