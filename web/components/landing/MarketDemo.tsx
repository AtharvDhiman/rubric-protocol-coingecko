"use client";

import { type CSSProperties, useState, useSyncExternalStore } from "react";
import {
  COINGECKO_API_URL,
  MARKET_DEMO_CASES,
  OBSERVED_VOLUME,
  VOLUME_SCALE,
  formatVolume,
} from "./market-demo";
import styles from "./home.module.css";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(listener: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export function MarketDemo() {
  const [active, setActive] = useState<(typeof MARKET_DEMO_CASES)[number]>(MARKET_DEMO_CASES[0]);
  const [motionOverride, setMotionOverride] = useState<boolean | null>(null);
  const reducedMotion = useSyncExternalStore(
    subscribeToMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true,
  );
  const playing = motionOverride ?? !reducedMotion;
  const volume = formatVolume(OBSERVED_VOLUME);
  const floor = formatVolume(active.floor);
  const comparison = OBSERVED_VOLUME >= active.floor ? "meets" : "falls below";
  const volumeChart = {
    "--observed-volume": `${(OBSERVED_VOLUME / VOLUME_SCALE) * 100}%`,
    "--sealed-floor": `${(active.floor / VOLUME_SCALE) * 100}%`,
  } as CSSProperties;

  return (
    <div className={styles.stage} data-motion={playing ? "playing" : "paused"}>
      <div className={styles.stageArt} aria-hidden="true" />
      <div className={`${styles.float} ${styles.sourceFloat}`} aria-hidden="true">
        <span>CoinGecko snapshot</span><strong>{volume}</strong>
      </div>
      <div className={`${styles.float} ${styles.ruleFloat}`} aria-hidden="true">
        <span>Sealed floor</span><strong>{floor}</strong>
      </div>
      <div className={`${styles.float} ${styles.chainFloat}`} aria-hidden="true">
        <span>Finalized slot</span><strong>{active.slot}</strong>
      </div>

      <article className={styles.console} data-case={active.id} aria-labelledby="wojak-demo">
        <header className={styles.caseHeader}>
          <h2 id="wojak-demo">WOJAK volume check</h2>
          <span className={styles.caseState} role="status">{active.state}</span>
        </header>
        <div className={styles.caseSwitch} role="group" aria-label="Sealed volume floor">
          {MARKET_DEMO_CASES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={active.id === item.id}
              onClick={() => setActive(item)}
            >
              {formatVolume(item.floor)} floor
            </button>
          ))}
        </div>
        <dl className={styles.caseMetrics}>
          <div>
            <dt><a href={COINGECKO_API_URL}>CoinGecko</a> 24h volume</dt>
            <dd>{volume}</dd>
          </div>
          <div><dt>Sealed floor</dt><dd>{floor}</dd></div>
        </dl>
        <div
          className={styles.volumeBar}
          style={volumeChart}
          role="img"
          aria-label={`Observed volume ${volume} ${comparison} the ${floor} floor`}
        />
        <div className={styles.caseTransfer}><span>{active.transfer}</span><strong>{active.amount}</strong></div>
        <div className={styles.caseMeta}>
          <span>10 Dec 2026 · {active.stamp}</span>
          <a href={active.taskUrl}>Open receipt <span aria-hidden="true">↗</span></a>
        </div>
        <p className={styles.caseSlot}>Devnet slot {active.slot}</p>
      </article>

      <button type="button" className={styles.motionToggle} onClick={() => setMotionOverride(!playing)}>
        {playing ? "Pause motion" : "Play motion"}
      </button>
    </div>
  );
}
