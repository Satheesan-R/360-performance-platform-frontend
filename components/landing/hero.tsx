import styles from "./landing.module.css";

export default function Hero() {
  return (
    <section
      className={styles.heroSplit}
      aria-labelledby="hero-title"
    >
      <div className={styles.heroGrid}>
        <div className={styles.heroCopy}>
          <span className={styles.heroBadge}>
            360° performance management
          </span>
          <h1 id="hero-title">
            <span>All-in-One</span> Employee Performance Platform
          </h1>
          <p className={styles.heroDescription}>
            Build review workflows, run 360° evaluations, and track employee
            development in one place.
          </p>
          <div className={styles.heroActions}>
            <a
              href="/login"
              className={styles.heroPrimary}
            >
              Get Started
            </a>
            <a
              href="#platform"
              className={styles.heroSecondary}
            >
              See How It Works
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
