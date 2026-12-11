"use client";

import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import bs58 from "bs58";
import { defaultScoutSettings, MONITORING_FOCUSES, scoutConfigSchema, scoutSettingsSchema, scoutSourceFailures, type MonitoringFocus, type ScoutSettings } from "@/lib/market-scout";
import { scoutCommandMessage, type ScoutCommand } from "@/lib/scout-command";
import { monitoringLink, monitoringSettings, scoutTemplates } from "@/lib/scout-templates";
import { ScoutEvidence, type ScoutEvidenceRow } from "./ScoutEvidence";

const thresholdFields = {
  emerging: { name: "minLiquidity", label: "Minimum pool reserve (USD)", fallback: 50_000, min: 0, max: 1e12, step: 100 },
  liquidity: { name: "liquidityDropPct", label: "Reserve drop (%)", fallback: 20, min: 1, max: 100, step: 1 },
  volume: { name: "volumeSpikeMultiplier", label: "Volume increase (multiple of prior)", fallback: 2, min: 1.1, max: 20, step: .1 },
  price: { name: "priceMovePct", label: "Absolute 24h price movement (%)", fallback: 20, min: 1, max: 500, step: 1 },
  holders: { name: "holderAlertPct", label: "Top-address share (%)", fallback: 50, min: 1, max: 100, step: 1 },
  pool_concentration: { name: "poolShareChangePoints", label: "Change in largest-pool share (points)", fallback: 10, min: 1, max: 100, step: 1 },
  risk: { name: "riskChangePoints", label: "Risk score change (points)", fallback: 15, min: 1, max: 100, step: 1 },
} as const;

function parseSettings(input: string) {
  try { return scoutSettingsSchema.safeParse(JSON.parse(input)).data; } catch { return undefined; }
}

type Agent = { paused: boolean; watchlist: string[]; intervalDays: number; intervalMinutes?: number | null; notificationsEnabled?: boolean; settings: ScoutSettings; lastRunAt?: string; nextRunAt?: string; expiresAt?: string | null; archivedAt?: string | null; expired?: boolean;
  runs?: { id: string; status: string; startedAt: string; errorCode: string | null; report?: unknown; snapshots: { mint: string; observedAt: string; evidence: ScoutEvidenceRow }[] }[] };
type WatchlistDraft = { focus?: MonitoringFocus; mint?: string; minimumUsd?: number };

export function ScoutControls({ draft }: { draft: WatchlistDraft }) {
  const { publicKey } = useWallet();
  const key = `${publicKey?.toBase58() ?? "disconnected"}:${draft.focus ?? ""}:${draft.mint ?? ""}:${draft.minimumUsd ?? ""}`;
  return <ScoutControlForm key={key} draft={draft} />;
}

type Notification = { id: string; message: string; taskId: string | null; createdAt: string; readAt: string | null };
type TelegramState = { available: false } | { available: true; connected: boolean; pendingId: string | null;
  highOnly: boolean; cooldownMinutes: number; deliveries: { state: string; attempts: number; updatedAt: string; reason: string | null }[] };


function ScoutControlForm({ draft }: { draft: WatchlistDraft }) {
  const { publicKey, signMessage } = useWallet();
  const initialTemplate = draft.focus ? scoutTemplates[draft.focus] : null;
  const [watch, setWatch] = useState(draft.mint ?? "");
  const [interval, setInterval] = useState(initialTemplate?.intervalMinutes ?? 1440);
  const [paused, setPaused] = useState(false);
  const [expiry, setExpiry] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [telegram, setTelegram] = useState<TelegramState | null>(null);
  const [telegramInvite, setTelegramInvite] = useState("");
  const [highOnly, setHighOnly] = useState(false);
  const [cooldown, setCooldown] = useState(30);

  const [settings, setSettings] = useState(JSON.stringify(draft.focus ? monitoringSettings(draft.focus, draft.minimumUsd) : defaultScoutSettings, null, 2));
  const [agent, setAgent] = useState<Agent | null>(null);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const config = parseSettings(settings);
  const focus = config?.monitoringFocus;
  const threshold = focus && focus !== "verification" ? thresholdFields[focus] : null;
  const observed = agent?.runs?.flatMap(run => run.snapshots).map(row => row.observedAt).sort().at(-1);
  const expired = Boolean(agent?.expired);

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
      if (result.telegram) {
        setTelegram(result.telegram);
        setHighOnly(result.telegram.highOnly ?? false);
        setCooldown(result.telegram.cooldownMinutes ?? 30);
      }
      if (command.action.startsWith("telegram_")) {
        setTelegramInvite(typeof result.link === "string" ? result.link : "");
        setInfo(command.action === "telegram_start" ? "Start the bot in Telegram, then reload settings to confirm the account."
          : command.action === "telegram_disconnect" ? "Telegram disconnected." : "Telegram settings saved.");
        return;
      }

      if (command.action === "acknowledge") {
        setNotifications(previous => previous.map(event => event.id === command.notificationId ? { ...event, readAt: result.readAt } : event));
        return;
      }
      if (command.action === "read" || command.action === "run" || command.action === "archive") {
        setNotifications(result.notifications ?? []);
      }
      if (command.action === "run") {
        if (result.agent) setAgent(result.agent);
        setInfo("Run status: " + result.status + "." +
          (result.sourceFailures ? " " + result.sourceFailures + " market sources unavailable." : ""));
        return;
      }
      if (!result.agent) {
        setAgent(null);
        setInfo("No saved watchlist for this wallet yet.");
        return;
      }
      setAgent(result.agent);
      setWatch(result.agent.watchlist.join("\n"));
      setInterval(result.agent.intervalMinutes ?? result.agent.intervalDays * 1440);
      setPaused(result.agent.paused);
      setExpiry(result.agent.expiresAt?.slice(0, 16) ?? "");
      setNotificationsEnabled(result.agent.notificationsEnabled ?? true);
      setSettings(JSON.stringify(result.agent.settings, null, 2));
      setInfo(command.action === "archive" ? "Watchlist archived. Run and alert history remain available."
        : command.action === "configure" ? "Monitoring settings saved." : "Monitoring settings loaded.");
    } catch (error) {
      setInfo(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    try {
      if (interval > 1440 && interval % 1440 !== 0) throw new Error("Invalid day interval");
      const config = scoutConfigSchema.parse({
        watchlist: watch.split(/[\s,]+/).filter(Boolean), intervalDays: Math.ceil(interval / 1440),
        intervalMinutes: interval < 1440 ? interval : null, paused,
        settings: JSON.parse(settings), notificationsEnabled,
        expiresAt: expiry ? new Date(expiry + ":00Z").toISOString() : null,
      });
      void send({ action: "configure", config });
    } catch { setInfo("Choose a valid interval and up to four Solana mints. A token-specific template needs at least one mint."); }
  }

  return <section className="app-card" aria-labelledby="monitoring-controls">
    <h2 id="monitoring-controls">Your watchlist</h2>
    <details open={Boolean(initialTemplate)}>
      <summary>Monitoring templates</summary>
      <ul>{MONITORING_FOCUSES.map(focus => <li key={focus}>
        <a href={monitoringLink(focus, { mint: draft.mint })}>{scoutTemplates[focus].label}</a> · {scoutTemplates[focus].description}
      </li>)}</ul>
    </details>
    {initialTemplate && <div role="status" className="app-stack">
      <h3>Unsigned draft · {initialTemplate.label}</h3>
      <p>Target interval {initialTemplate.intervalMinutes} minutes.{draft.minimumUsd !== undefined && draft.focus === "emerging" ? ` Minimum reserve $${draft.minimumUsd.toLocaleString("en-US")}.` : ""} {draft.mint ? `Mint ${draft.mint}.` : ""}</p>
      {draft.focus === "verification" && draft.mint && <a href={`/create?marketMint=${draft.mint}`}>Review an unsigned escrow draft</a>}
    </div>}
    {!publicKey || !signMessage ? <p>Connect a wallet with message-signing support to save or run a watchlist.</p> : <>
      <p>Wallet signatures authorize research and configuration for your wallet.</p>
      <div className="app-stack">
        <label>Monitoring condition
          <select className="app-input" value={focus ?? ""} onChange={event => {
            const selected = MONITORING_FOCUSES.find(item => item === event.target.value);
            setSettings(JSON.stringify(selected ? monitoringSettings(selected) : defaultScoutSettings, null, 2));
            if (selected) setInterval(scoutTemplates[selected].intervalMinutes);
          }}>
            <option value="">General Scout</option>
            {MONITORING_FOCUSES.map(item => <option key={item} value={item}>{scoutTemplates[item].label}</option>)}
          </select>
        </label>
        {threshold && config && <label>{threshold.label}
          <input className="app-input" type="number" min={threshold.min} max={threshold.max} step={threshold.step}
            value={config[threshold.name] ?? threshold.fallback} onChange={event => {
              if (Number.isFinite(event.target.valueAsNumber)) {
                setSettings(JSON.stringify({ ...config, [threshold.name]: Math.max(threshold.min, Math.min(threshold.max, event.target.valueAsNumber)) }, null, 2));
              }
            }} />
        </label>}
        <label>Solana token mints
          <textarea className="app-input" rows={4} value={watch} onChange={event => setWatch(event.target.value)} placeholder="One mint per line" />
        </label>
        <label>Run interval in minutes
          <input className="app-input" type="number" min="15" max="43200" step="1" value={interval} onChange={event => setInterval(event.target.valueAsNumber)} />
        </label>
        <p>Jobs run when the scheduler next has capacity. Longer intervals use fewer CoinGecko requests. For intervals above one day, use whole days.</p>
        <label>Expires at (UTC, optional)
          <input className="app-input" type="datetime-local" value={expiry} onChange={event => setExpiry(event.target.value)} />
        </label>
        <label><input type="checkbox" checked={paused} onChange={event => setPaused(event.target.checked)} /> Pause scheduled runs</label>
        <label><input type="checkbox" checked={notificationsEnabled} onChange={event => setNotificationsEnabled(event.target.checked)} /> Send market and run alerts to my Rubric inbox</label>
        <details><summary>Discovery filters and risk weights</summary>
          <label>JSON configuration<textarea className="app-input" rows={13} spellCheck={false} value={settings} onChange={event => setSettings(event.target.value)} /></label>
        </details>
        <p>{paused ? "Paused rule" : "Read-only monitoring"} · {interval || "Choose an"} minute interval · {expiry ? "Expires " + expiry.replace("T", " ") + " UTC" : "No expiry"}</p>
        <div className="app-actions">
          <button className="btn" onClick={save} disabled={busy || !config}>Sign and save</button>{" "}
          <button className="btn" onClick={() => void send({ action: "read" })} disabled={busy}>Load settings and history</button>{" "}
          <button className="btn" onClick={() => void send({ action: "run" })} disabled={busy || expired || agent?.paused}>Run agent now</button>
          {agent && !agent.archivedAt && <button className="btn" onClick={() => void send({ action: "archive" })} disabled={busy}>Sign to archive watchlist</button>}
        </div>
      </div>
      {telegram && <details className="app-stack"><summary>Telegram alerts</summary>
        {!telegram.available ? <p>Telegram delivery is unavailable in this environment.</p> : <>
          <p>{telegram.connected ? "Telegram connected" : "Telegram disconnected"}. The Rubric inbox records alerts independently.</p>
          {!telegram.connected && <button className="btn" disabled={busy}
            onClick={() => void send({ action: "telegram_start" })}>Sign to link Telegram</button>}
          {telegramInvite && <p><a href={telegramInvite} target="_blank" rel="noreferrer">Open the Telegram invite</a>
            {" · "}<button className="btn" disabled={busy} onClick={() => void send({ action: "read" })}>Check link status</button></p>}
          {telegram.pendingId && <button className="btn" disabled={busy}
            onClick={() => telegram.pendingId && void send({ action: "telegram_confirm", claimId: telegram.pendingId })}>Confirm this Telegram account</button>}
          {telegram.connected && <div className="app-stack">
            <label><input type="checkbox" checked={highOnly} onChange={event => setHighOnly(event.target.checked)} /> High-severity alerts only</label>
            <label>Minimum minutes between messages
              <input className="app-input" type="number" min="5" max="1440" step="1" value={cooldown || ""}
                onChange={event => setCooldown(event.target.valueAsNumber || 0)} />
            </label>
            <button className="btn" disabled={busy || cooldown < 5 || cooldown > 1440}
              onClick={() => void send({ action: "telegram_preferences", highOnly, cooldownMinutes: cooldown })}>Sign Telegram preferences</button>
            <button className="btn" disabled={busy}
              onClick={() => void send({ action: "telegram_disconnect" })}>Sign to disconnect Telegram</button>
          </div>}
          {telegram.deliveries.length > 0 && <ul>{telegram.deliveries.map((row, i) => <li key={row.updatedAt + ":" + i}>
            <time dateTime={row.updatedAt}>{row.updatedAt}</time> · {row.state} · attempt {row.attempts}{row.reason && " · " + row.reason}
          </li>)}</ul>}
        </>}
      </details>}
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
      <p>Last run {agent.lastRunAt ?? "Pending"} · Last observation {observed ?? "Pending"} · Next eligible {agent.archivedAt ? "Archived" : expired ? "Expired" : agent.paused ? "Paused" : agent.nextRunAt}</p>
      {agent.runs?.map(run => <details key={run.id}>
        <summary>{run.startedAt} · {run.status}</summary>
        {run.errorCode && <p>{run.errorCode}</p>}
          {scoutSourceFailures(run.report) > 0 && <p>{scoutSourceFailures(run.report)} market sources unavailable</p>}
        <ScoutEvidence items={run.snapshots.map(row => row.evidence)} />
      </details>)}
    </>}
  </section>;
}
