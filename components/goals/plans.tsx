"use client";

import { useEffect, useState } from "react";
import type { PlanFilter, PlanList, PlanQuery, PlansAdapter } from "./plans.types";
import { countText, formatDate } from "./plans-utils";
import styles from "./plans.module.css";

interface Props {
  adapter: PlansAdapter;
  query: PlanQuery;
  onQueryChange: (query: PlanQuery) => void;
  onView: (id: string) => void;
  onCreate?: () => void;
  prototype?: boolean;
  refreshKey?: number;
}
interface Result { key: string; adapter: PlansAdapter; retry: number; refreshKey: number; data?: PlanList; error?: boolean }
const filters: PlanFilter[] = ["all", "active", "draft", "closed", "archived"];
const metrics = ["total", "active", "draft", "closed", "archived"] as const;
const requestKey = (query: PlanQuery) => JSON.stringify([query.search, query.status, query.page, query.limit]);

export default function GoalPlans({ adapter, query, onQueryChange, onView, onCreate, prototype = false, refreshKey = 0 }: Props) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const { search, status, page, limit } = query;
  const current = result?.key === requestKey(query) && result.adapter === adapter && result.retry === retry && result.refreshKey === refreshKey ? result : null;
  const data = current?.data;

  useEffect(() => {
    const controller = new AbortController();
    const requested = { search, status, page, limit };
    const timer = setTimeout(() => {
      Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return adapter.list(requested, controller.signal);
      }).then(value => {
        if (controller.signal.aborted) return;
        if (value.pagination.page !== page || value.pagination.limit !== limit ||
          !Number.isSafeInteger(value.pagination.total) || value.pagination.total < 0) throw new Error("Unexpected plan page");
        setResult({ key: requestKey(requested), adapter, retry, refreshKey, data: value });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ key: requestKey(requested), adapter, retry, refreshKey, error: true });
      });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [adapter, search, status, page, limit, retry, refreshKey]);

  const totalPages = data ? Math.max(1, Math.ceil(data.pagination.total / data.pagination.limit)) : 1;

  return <main className={styles.plans} aria-labelledby="goal-plans-title">
    <p className={styles.crumb}>Goal &amp; OKR / Goal Plans</p>
    <header className={styles.heading}>
      <div><h1 id="goal-plans-title">Goal Plans</h1><p>Manage goal periods and review plan policies.</p></div>
      {data?.access.createPlan && <button type="button" className={styles.primary} disabled={!onCreate} title={!onCreate ? "Available in UI 03" : undefined} onClick={onCreate}>+ Create Goal Plan</button>}
    </header>
    {prototype && <p className={styles.note}>Interactive prototype · Sample plans and drafts are held in browser memory and reset on a full reload.</p>}
    <section className={styles.stats} aria-label="Plan summary">
      {metrics.map(kind => <article className={`${styles.card} ${styles.stat}`} key={kind}>
        <h2>{kind[0].toUpperCase() + kind.slice(1)} plans</h2>
        <strong>{!current ? "…" : countText(data?.summary[kind] ?? null)}</strong>
      </article>)}
    </section>
    <section className={`${styles.card} ${styles.filters}`} aria-label="Filter goal plans">
      <label htmlFor="goal-plan-search">Search Goal Plans</label>
      <input id="goal-plan-search" type="search" maxLength={120} value={search} placeholder="Search by title or description" onChange={event => onQueryChange({ ...query, search: event.target.value, page: 1 })} />
      <div className={styles.tabs} role="group" aria-label="Plan status">
        {filters.map(filter => <button key={filter} type="button" aria-pressed={status === filter} onClick={() => onQueryChange({ ...query, status: filter, page: 1 })}>{filter[0].toUpperCase() + filter.slice(1)}</button>)}
      </div>
    </section>
    {!current ? <div className={`${styles.card} ${styles.state}`} aria-busy="true"><p role="status">Loading Goal Plans…</p></div>
      : current.error || !data ? <div className={`${styles.card} ${styles.state}`}>
        <p role="alert">Unable to load Goal Plans. Please try again.</p><button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
      </div> : <>
        <p role="status">{data.pagination.total} matching {data.pagination.total === 1 ? "plan" : "plans"}</p>
        {data.plans.length > 0 ? <div className={styles.grid}>{data.plans.map(plan => <article className={`${styles.card} ${styles.plan}`} key={plan.id}>
          <div className={styles.row}><span className={styles.symbol} aria-hidden="true">GP</span><span className={`${styles.badge} ${styles[plan.status]}`}>{plan.status}</span></div>
          <h2>{plan.title}</h2><p>{plan.description || "No description"}</p>
          <p><time dateTime={plan.startDate}>{formatDate(plan.startDate)}</time> – <time dateTime={plan.endDate}>{formatDate(plan.endDate)}</time></p>
          <div className={`${styles.row} ${styles.footer}`}>
            <span>{plan.visibleObjectives === null ? "Visible objectives unavailable" : `${countText(plan.visibleObjectives)} visible objectives`}</span>
            {plan.canViewDetails && <button type="button" aria-label={`View plan: ${plan.title}`} onClick={() => onView(plan.id)}>View plan</button>}
          </div>
        </article>)}</div> : <div className={`${styles.card} ${styles.state}`}>
          <h2>{page > totalPages ? "No plans on this page" : search || status !== "all" ? "No matching Goal Plans" : "No Goal Plans yet"}</h2>
          <p>{page > totalPages ? "Return to the first page to see available plans." : "Plans will appear here when they are available in this view."}</p>
          <div className={styles.tabs}>
            {(search || status !== "all") && <button type="button" onClick={() => onQueryChange({ ...query, search: "", status: "all", page: 1 })}>Clear filters</button>}
            {page > 1 && <button type="button" onClick={() => onQueryChange({ ...query, page: 1 })}>First page</button>}
          </div>
        </div>}
        <nav className={`${styles.row} ${styles.pagination}`} aria-label="Goal Plan pages">
          <button type="button" disabled={page <= 1} onClick={() => onQueryChange({ ...query, page: page - 1 })}>Previous</button>
          <span>{page > totalPages ? `Page ${page} is outside the available ${totalPages} ${totalPages === 1 ? "page" : "pages"}` : `Page ${page} of ${totalPages}`}</span>
          <button type="button" disabled={page >= totalPages} onClick={() => onQueryChange({ ...query, page: page + 1 })}>Next</button>
        </nav>
      </>}
  </main>;
}
