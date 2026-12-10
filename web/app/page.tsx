import Link from "next/link";
import { MainnetBanner } from "@/components/MainnetBanner";
import { RubricMark } from "@/components/RubricMark";
import { MarketDemo } from "@/components/landing/MarketDemo";
import { COINGECKO_API_URL, MARKET_DEMO_CASES, formatVolume } from "@/components/landing/market-demo";
import styles from "@/components/landing/home.module.css";

export default function LandingPage() {
  return (
    <div className={styles.page}>
      <MainnetBanner />
      <header className={styles.top}>
        <div className={`${styles.container} ${styles.navigation}`}>
          <Link href="/" className={styles.brand}>
            <RubricMark /> Rubric
          </Link>
          <nav className={styles.navLinks} aria-label="Main navigation">
            <a href="#verdict-log">Settlements</a>
            <a href="#how-it-works">How it’s verified</a>
            <Link href="/docket">Docket</Link>
          </nav>
          <div className={styles.navEnd}>
            <span className={styles.network}>Devnet demo</span>
            <Link href="/research" className={styles.researchLink}>Open research <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </header>

      <main>
        <section className={styles.hero} aria-labelledby="landing-title">
          <div className={`${styles.container} ${styles.heroLayout}`}>
            <div className={styles.heroCopy}>
              <p className={styles.overline}>CoinGecko-powered escrow</p>
              <h1 id="landing-title">A payout you can <em>prove.</em></h1>
              <p className={styles.intro}>
                Set a market rule before work begins. Rubric checks fresh CoinGecko data and settles the escrow on Solana.
              </p>
              <div className={styles.actions}>
                <Link className={styles.primary} href="/research">Try token research <span aria-hidden="true">↗</span></Link>
                <a className={styles.secondary} href="#verdict-log">See verified cases <span aria-hidden="true">↓</span></a>
              </div>
            </div>
            <MarketDemo />
          </div>
        </section>

        <section className={styles.stats} aria-label="Verified demo results">
          <dl className={styles.container}>
            <div><dt>Devnet cases finalized</dt><dd>{MARKET_DEMO_CASES.length}</dd></div>
            {MARKET_DEMO_CASES.map((item) => (
              <div key={item.id}><dt>{item.transfer}</dt><dd>{item.amount}</dd></div>
            ))}
          </dl>
        </section>

        <section id="verdict-log" className={`${styles.container} ${styles.proofs}`} aria-labelledby="proof-title">
          <header className={styles.proofHeader}>
            <h2 id="proof-title" className={styles.sectionTitle}>One token. Two outcomes.</h2>
            <small>Verified Devnet settlements · 10 Dec 2026</small>
          </header>
          <div className={styles.results}>
            {MARKET_DEMO_CASES.map((item) => (
              <article className={styles.result} data-case={item.id} key={item.id}>
                <header><h3>{item.result}</h3><strong>{item.amount}</strong></header>
                <p>
                  CoinGecko volume {item.id === "payout" ? "cleared" : "fell below"} the {formatVolume(item.floor)} floor.
                </p>
                <a href={item.txUrl}>
                  View {item.id} on Solana <span aria-hidden="true">↗</span>
                </a>
              </article>
            ))}
          </div>
        </section>

        <section id="how-it-works" className={styles.how} aria-labelledby="how-title">
          <div className={styles.container}>
            <h2 id="how-title" className={styles.sectionTitle}>How it’s verified.</h2>
            <ol className={styles.steps}>
              <li><strong>Sealed clause</strong><p>The task’s acceptance rule is committed on Solana before work begins.</p></li>
              <li><strong>CoinGecko snapshot</strong><p>The AI judge receives the observed market value, source and timestamp.</p></li>
              <li><strong>Solana receipt</strong><p>The program settles escrow and records the verdict’s reasoning hash.</p></li>
            </ol>
            <details className={styles.trail}>
              <summary>Inspect both on-chain reasoning hashes</summary>
              <p>Each hash matched the public verdict and its CoinGecko evidence.</p>
              <dl>
                {MARKET_DEMO_CASES.map((item) => (
                  <div key={item.id}>
                    <dt>{item.result}</dt>
                    <dd><code>{item.reasoningHash}</code></dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.container}>
          <Link href="/" className={styles.brand}><RubricMark size={24} /> Rubric</Link>
          <Link href="/create">Create a rubric</Link>
          <a href={COINGECKO_API_URL}>Powered by CoinGecko API</a>
        </div>
      </footer>
    </div>
  );
}
