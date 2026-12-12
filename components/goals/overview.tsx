"use client";
import { verifiedLabel } from "./overview-utils";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { OverviewAction, OverviewData, OverviewDestinations, OverviewLoad } from "./overview.types";
import { decisions, decisionLabels, formatCount, formatProgress, label, pendingTotal, validatePlanContext } from "./overview-utils";
import styles from "./overview.module.css";

interface OverviewProps {
  load: OverviewLoad;
  destinations?: OverviewDestinations;
  onAction?: (action: OverviewAction) => void;
  preview?: boolean;
  refreshKey?: number;
}

interface Selection { planId: string | null; revision: number }
interface Result { selection: Selection; load: OverviewLoad; refreshKey: number; data?: OverviewData; error?: string }
const noDestinations: OverviewDestinations = {};

export default function GoalOverview({ load, destinations = noDestinations, onAction, preview = false, refreshKey = 0 }: OverviewProps) {
  const [selection, setSelection] = useState<Selection>({ planId: null, revision: 0 });
  const [result, setResult] = useState<Result | null>(null);
  const current = result?.selection === selection && result.load === load && result.refreshKey === refreshKey ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    // Also catch synchronous adapter errors. Never retain data from another selection.
    Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return load(selection.planId, controller.signal);
    }).then(data => {
      if (controller.signal.aborted) return;
      validatePlanContext(data, selection.planId);
      setResult({ selection, load, refreshKey, data });
    }).catch(() => {
      if (!controller.signal.aborted) {
        setResult({ selection, load, refreshKey, error: "Unable to load dashboard data. Please try again." });
      }
    });
    return () => controller.abort();
  }, [load, selection, refreshKey]);

  const data = current?.data;
  const summary = data?.summary;
  const activePlans = data?.plans.filter(plan => plan.status === "active" && (
    selection.planId === null || selection.planId === plan.id
  )) ?? [];

  function actionLink(href: string, action: OverviewAction, text: string, accessibleName?: string, primary = false) {
    return <Link href={href} className={primary ? styles.button : styles.link} aria-label={accessibleName} onClick={() => onAction?.(action)}>{text}</Link>;
  }

  return <main className={styles.overview} aria-labelledby="goal-overview-title">
    <p className={styles.crumb}>Goal &amp; OKR / Overview</p>
    <header className={styles.heading}>
      <div><h1 id="goal-overview-title">Goal &amp; OKR Overview</h1><p>Track objectives, alignment and measurable outcomes.</p></div>
      {preview && <span className={styles.previewBadge}>Design preview · sample data</span>}
    </header>
    {preview && <p className={styles.previewNote}>This preview uses fictional records. Your saved goals are available in the <Link href="/hr/goals">Goals workspace</Link>.</p>}

    {!current ? <section className={`${styles.card} ${styles.state}`} aria-busy="true"><p role="status">Loading dashboard…</p></section>
      : current.error || !data || !summary ? <section className={`${styles.card} ${styles.state}`}>
        <h2>Dashboard unavailable</h2><p role="alert">{current.error ?? "Dashboard data is unavailable."}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => setSelection(previous => ({ ...previous, revision: previous.revision + 1 }))}>Retry</button>
          {selection.planId !== null && <button type="button" className={styles.secondaryButton} onClick={() => setSelection({ planId: null, revision: 0 })}>All plans</button>}
        </div>
      </section> : <>
        <div className={styles.toolbar}>
          <label className={styles.filter} htmlFor="overview-plan">Goal Plan
            <select id="overview-plan" value={selection.planId ?? ""} onChange={event => setSelection({ planId: event.target.value || null, revision: 0 })}>
              <option value="">All authorized plans</option>
              {data.plans.map(plan => <option key={plan.id} value={plan.id}>{plan.title}</option>)}
            </select>
          </label>
          <div className={styles.actions}>
            {data.access.createPlan && destinations.createPlan && actionLink(destinations.createPlan, { kind: "createPlan" }, "+ Goal plan", undefined, true)}
            {data.access.createGoal && destinations.createGoal && actionLink(destinations.createGoal, { kind: "createGoal" }, "+ Create objective", undefined, true)}
            {data.access.proposeGoal && destinations.proposeGoal && actionLink(destinations.proposeGoal, { kind: "proposeGoal" }, "+ Propose goal", undefined, true)}
          </div>
        </div>
        <section className={styles.metrics} aria-label="Overview summary">
          <Metric title="Visible objectives" value={formatCount(summary.visibleObjectives)}>Authorized population</Metric>
          <Metric title="My active goals" value={formatCount(summary.myActiveGoals)}>Accountable ownership</Metric>
          <Metric title="Avg. verified progress" value={formatProgress(summary.averageVerifiedProgress)}>{summary.verifiedSampleSize} measurable goals · not a rating</Metric>
          <Metric title="Pending decisions" value={formatCount(pendingTotal(summary.pendingDecisions))}>Eligible independent decisions</Metric>
        </section>

        <section className={styles.card} aria-labelledby="overview-active-plans">
          <h2 id="overview-active-plans">Active Goal Plans</h2>
          {!activePlans.length ? <p className={styles.empty}>No active plans in this view.</p> : <ul className={styles.list}>
            {activePlans.map(plan => <li key={plan.id} className={styles.line}>
              <div><strong>{plan.title}</strong><small><time dateTime={plan.startDate}>{plan.startDate}</time> – <time dateTime={plan.endDate}>{plan.endDate}</time> · {label(plan.status)}</small></div>
              {plan.canViewDetails && destinations.plan && actionLink(destinations.plan(plan.id), { kind: "plan", id: plan.id }, "View plan", `View plan: ${plan.title}`)}
            </li>)}
          </ul>}
        </section>

        <div className={styles.columns}>
          <section className={styles.card} aria-labelledby="overview-objectives">
            <h2 id="overview-objectives">Objectives at a glance</h2>
            <p className={styles.description}>{summary.visibleObjectives === null ? `Showing ${data.goals.length} objectives. Total unavailable.` : `Showing ${data.goals.length} of ${summary.visibleObjectives} visible objectives.`}</p>
            {!data.goals.length ? <p className={styles.empty}>{summary.visibleObjectives === 0 ? "No visible objectives in this view." : "No objective preview available for this view."}</p> : <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className={styles.srOnly}>Visible objectives with their owners, lifecycle, approval, reported progress and verified progress</caption>
                <thead><tr><th scope="col">Objective / owner</th><th scope="col">Scope / status</th><th scope="col">Reported</th><th scope="col">Verified</th></tr></thead>
                <tbody>{data.goals.map(goal => <tr key={goal.id}>
                  <th scope="row" className={styles.objectiveCell}>
                    {goal.canViewDetails && destinations.goal ? actionLink(destinations.goal(goal.id), { kind: "goal", id: goal.id }, goal.title) : <strong>{goal.title}</strong>}
                    <small>{goal.ownerName}</small><small>{data.plans.find(plan => plan.id === goal.planId)?.title ?? "Plan unavailable"}</small>
                  </th>
                  <td className={styles.statusCell}>{label(goal.scope)}<small>{label(goal.status)} · {label(goal.approval)}</small></td>
                  <td className={styles.reportedCell}><Progress value={goal.reportedProgress} title={goal.title} /></td>
                  <td className={styles.verifiedCell}><Progress value={goal.verifiedProgress} title={goal.title} unverified={goal.unverified} verified /></td>
                </tr>)}</tbody>
              </table>
            </div>}
          </section>

          <section className={styles.card} aria-labelledby="overview-action-center">
            <h2 id="overview-action-center">Action Center</h2>
            <ul className={styles.list}>{decisions.map(kind => {
              const count = formatCount(summary.pendingDecisions[kind]);
              const destination = destinations.decisions?.[kind];
              return <li className={styles.line} key={kind}>
                <div><strong>{decisionLabels[kind]}</strong><small>{count === "Unavailable" ? count : `${count} pending${preview ? " · sample" : ""}`}</small></div>
                {data.access.decisionPages[kind] && destination && actionLink(destination, { kind: "decision", decision: kind }, "Open", `Open ${decisionLabels[kind].toLowerCase()}`)}
              </li>;
            })}</ul>
            <p className={styles.actionNote}>Actions become available when their workflow pages are implemented and you have access.</p>
          </section>
        </div>
      </>}
  </main>;
}

function Metric({ title, value, children }: { title: string; value: string; children: ReactNode }) {
  return <article className={`${styles.card} ${styles.metric}`}><h2>{title}</h2><strong className={styles.number}>{value}</strong><small>{children}</small></article>;
}

function Progress({ value, title, unverified, verified = false }: { value: number | null; title: string; unverified?: boolean; verified?: boolean }) {
  const text = verifiedLabel(value, verified && unverified, formatProgress(value));
  return <div className={styles.progress}>
    <span className={styles.mobileProgressLabel}>{verified ? "Verified" : "Reported"}</span><span>{text}</span>
    {text !== "Unavailable" && <div className={styles.track} role="progressbar" aria-label={`${verified ? "Verified" : "Reported"} progress: ${title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value!} aria-valuetext={text}>
      <span className={verified ? styles.verifiedBar : styles.reportedBar} style={{ width: `${value}%` }} />
    </div>}
  </div>;
}
