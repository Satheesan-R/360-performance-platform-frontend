"use client";

import { useEffect, useState } from "react";
import type { PlanDetail, PlansAdapter } from "./plans.types";
import { countText, formatDate, statuses } from "./plans-utils";
import styles from "./plans.module.css";

interface Props { id: string; adapter: PlansAdapter; onBack: () => void; prototype?: boolean }
interface Result { id: string; adapter: PlansAdapter; retry: number; plan?: PlanDetail; error?: boolean }

export default function GoalPlanDetail({ id, adapter, onBack, prototype = false }: Props) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const current = result?.id === id && result.adapter === adapter && result.retry === retry ? result : null;
  const plan = current?.plan;

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return adapter.detail(id, controller.signal);
    }).then(value => {
      if (controller.signal.aborted) return;
      if (value.id !== id || !value.canViewDetails) throw new Error("Plan unavailable");
      setResult({ id, adapter, retry, plan: value });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ id, adapter, retry, error: true });
    });
    return () => controller.abort();
  }, [id, adapter, retry]);

  const information = plan ? [
    ["Independent approval", plan.approvalRequired === null ? "Unavailable" : plan.approvalRequired ? "Required" : "Configured exemption (policy restricted)"],
    ["Grace period", plan.graceDays === null || countText(plan.graceDays) === "Unavailable" ? "Unavailable" : `${plan.graceDays} ${plan.graceDays === 1 ? "day" : "days"}`],
    ["Visible objectives", countText(plan.visibleObjectives)],
    ["Business version", countText(plan.version)],
  ] : [];

  return <main className={styles.plans} aria-labelledby="goal-plan-title">
    <p className={styles.crumb}>Goal &amp; OKR / Goal Plans / Details</p>
    <div><button type="button" onClick={onBack}>All Goal Plans</button></div>
    {prototype && <p className={styles.note}>Design preview · sample data</p>}
    {!current ? <section className={`${styles.card} ${styles.state}`} aria-busy="true"><h1 id="goal-plan-title">Goal Plan Details</h1><p role="status">Loading Goal Plan…</p></section>
      : current.error || !plan ? <section className={`${styles.card} ${styles.state}`}>
        <h1 id="goal-plan-title">Plan unavailable</h1><p role="alert">This plan is unavailable or you do not have access to it.</p><button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
      </section> : <>
        <header className={styles.heading}>
          <div><h1 id="goal-plan-title">{plan.title}</h1><p><time dateTime={plan.startDate}>{formatDate(plan.startDate)}</time> – <time dateTime={plan.endDate}>{formatDate(plan.endDate)}</time></p></div>
          <span className={`${styles.badge} ${styles[plan.status]}`}>{plan.status}</span>
        </header>
        <section className={styles.card} aria-labelledby="plan-information-title">
          <h2 id="plan-information-title">Plan information</h2><p>{plan.description || "No description"}</p>
          <dl className={styles.information}>{information.map(([key, value]) => <div className={`${styles.row} ${styles.keyValue}`} key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        </section>
        <section className={styles.card} aria-labelledby="plan-lifecycle-title">
          <h2 id="plan-lifecycle-title">Plan lifecycle</h2>
          <ol className={styles.steps}>{statuses.map(status => <li key={status} aria-current={status === plan.status ? "step" : undefined}><strong>{status}</strong></li>)}</ol>
          <p>Closed and archived plans are read-only. Closing does not complete unfinished Goals.</p>
        </section>
      </>}
  </main>;
}
