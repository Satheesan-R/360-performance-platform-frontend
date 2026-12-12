"use client";
import { verifiedLabel } from "./overview-utils";

import { useEffect, useId, useState } from "react";
import type { ObjectiveList, ObjectiveQuery, ObjectiveRow, ObjectivesAdapter } from "./objectives.types";
import { approvals, defaultQuery, label, lifecycles, progressText, scopes } from "./objectives-utils";
import { formatCount } from "./overview-utils";
import styles from "./objectives.module.css";

interface Props {
  adapter: ObjectivesAdapter;
  query: ObjectiveQuery;
  onQueryChange: (query: ObjectiveQuery) => void;
  refreshKey?: number;
  prototype?: boolean;
  onCreate?: () => void;
  onPropose?: () => void;
  onView?: (id: string) => void;
}
interface Result { key: string; adapter: ObjectivesAdapter; retry: number; refreshKey: number; data?: ObjectiveList; error?: boolean }
const queryKey = (query: ObjectiveQuery) => JSON.stringify([query.search, query.planId, query.scope, query.status, query.approval, query.page, query.limit]);
const metricNames = ["total", "active", "draft", "completed", "cancelled"] as const;

export default function Objectives({ adapter, query, onQueryChange, refreshKey = 0, prototype = false, onCreate, onPropose, onView }: Props) {
  const id = useId();
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [expanded, setExpanded] = useState<{ id: string; result: Result; query: ObjectiveQuery } | null>(null);
  const { search, planId, scope, status, approval, page, limit } = query;
  const current = result?.key === queryKey(query) && result.adapter === adapter && result.retry === retry && result.refreshKey === refreshKey ? result : null;
  const data = current?.data;
  const plans = data?.plans ?? result?.data?.plans ?? [];

  useEffect(() => {
    const controller = new AbortController();
    const requested = { search, planId, scope, status, approval, page, limit };
    const timer = setTimeout(() => {
      Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return adapter.list(requested, controller.signal);
      }).then(value => {
        if (controller.signal.aborted) return;
        if (value.pagination.page !== page || value.pagination.limit !== limit || !Number.isSafeInteger(value.pagination.total) || value.pagination.total < 0 || value.objectives.length > limit) throw new Error("Unexpected objective page");
        const lastPage = Math.max(1, Math.ceil(value.pagination.total / limit));
        if (page > lastPage) { setExpanded(null); onQueryChange({ ...requested, page: lastPage }); return; }
        setResult({ key: queryKey(requested), adapter, retry, refreshKey, data: value });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ key: queryKey(requested), adapter, retry, refreshKey, error: true });
      });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [adapter, search, planId, scope, status, approval, page, limit, retry, refreshKey, onQueryChange]);

  function update(key: keyof ObjectiveQuery, value: string | number) {
    setExpanded(null);
    onQueryChange({ ...query, [key]: value, page: key === "page" ? Number(value) : 1 });
  }
  const totalPages = data ? Math.max(1, Math.ceil(data.pagination.total / limit)) : 1;

  return <main className={styles.objectives} aria-labelledby={`${id}-title`}>
    <p className={styles.crumb}>Goal &amp; OKR / Objectives</p>
    <header className={styles.heading}>
      <div><h1 id={`${id}-title`}>Objectives</h1><p>Track organizational goals and measurable achievements.</p></div>
      <div className={styles.actions}>
        {data?.access.createGoal && <button type="button" className={styles.primary} disabled={!onCreate} title={!onCreate ? "Available in UI 05" : undefined} onClick={onCreate}>+ Create Objective</button>}
        {data?.access.proposeGoal && <button type="button" disabled={!onPropose} title={!onPropose ? "Available in UI 05" : undefined} onClick={onPropose}>+ Propose Goal</button>}
      </div>
    </header>
    {prototype && <p className={styles.note}>Interactive prototype · Shared sample data · Browser memory only · Goal Details and Key Result definitions available</p>}
    <section className={styles.metrics} aria-label="Objective summary counts">
      {metricNames.map(kind => <article className={`${styles.card} ${styles.metric}`} key={kind}><h2>{label(kind)} objectives</h2><strong>{!current ? "…" : formatCount(data?.summary[kind] ?? null)}</strong></article>)}
    </section>
    <section className={`${styles.card} ${styles.filters}`} aria-label="Filter objectives">
      <label htmlFor={`${id}-search`}>Search<input id={`${id}-search`} type="search" value={search} maxLength={120} placeholder="Search objective or owner" onChange={event => update("search", event.target.value)} /></label>
      <label htmlFor={`${id}-plan`}>Goal Plan<select id={`${id}-plan`} value={planId} onChange={event => update("planId", event.target.value)}>
        <option value="all">All Plans</option>
        {planId !== "all" && !plans.some(plan => plan.id === planId) && <option value={planId}>Selected plan unavailable</option>}
        {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.title}</option>)}
      </select></label>
      <label htmlFor={`${id}-scope`}>Scope<select id={`${id}-scope`} value={scope} onChange={event => update("scope", event.target.value)}><option value="all">All scopes</option>{scopes.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label>
      <label htmlFor={`${id}-status`}>Lifecycle<select id={`${id}-status`} value={status} onChange={event => update("status", event.target.value)}><option value="all">All statuses</option>{lifecycles.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label>
      <label htmlFor={`${id}-approval`}>Approval<select id={`${id}-approval`} value={approval} onChange={event => update("approval", event.target.value)}><option value="all">All approvals</option>{approvals.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label>
      <button type="button" onClick={() => { setExpanded(null); onQueryChange({ ...defaultQuery }); }}>Clear filters</button>
    </section>
    {!current ? <section className={`${styles.card} ${styles.state}`} aria-busy="true"><p role="status">Loading objectives…</p></section>
      : current.error || !data ? <section className={`${styles.card} ${styles.state}`}><p role="alert">Unable to load objectives. Please try again.</p><button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></section>
      : <section className={styles.card} aria-labelledby={`${id}-list`}>
        <div className={styles.resultHeading}><h2 id={`${id}-list`}>Objective list</h2><p role="status">{data.pagination.total} matching {data.pagination.total === 1 ? "objective" : "objectives"}</p></div>
        {!data.objectives.length ? <p className={styles.empty}>{data.summary.total === 0 ? "No objectives in this view." : "No matching objectives."}</p>
          : <div className={styles.tableWrap} role="region" aria-label="Objective results table" tabIndex={0}>
            <table className={styles.table}>
              <caption className={styles.srOnly}>Objectives with Plan, scope, accountable owner, independent lifecycle and approval, reported and verified progress</caption>
              <thead><tr>{["Objective / Goal Plan", "Scope", "Owner", "Lifecycle", "Approval", "Reported", "Verified", "Action"].map(text => <th key={text} scope="col">{text}</th>)}</tr></thead>
              <tbody>{data.objectives.map(row => {
                const open = expanded?.result === current && expanded.query === query && expanded.id === row.id;
                return <ObjectiveRows key={row.id} row={row} open={open} controls={`${id}-${encodeURIComponent(row.id)}`} onView={onView}
                  toggle={() => setExpanded(open ? null : { id: row.id, result: current, query })} />;
              })}</tbody>
            </table>
          </div>}
        <nav className={styles.pagination} aria-label="Objective pages">
          <span>Page {page} of {totalPages}</span>
          <div className={styles.actions}><button type="button" disabled={page <= 1} onClick={() => update("page", page - 1)}>Previous</button><button type="button" disabled={page >= totalPages} onClick={() => update("page", page + 1)}>Next</button></div>
        </nav>
      </section>}
    <p className={styles.footnote}>Reported and verified progress are separate. Unavailable is not 0%. Counts cover all authorized Goals, before filters.</p>
  </main>;
}

function Pill({ value }: { value: string | null }) { return <span className={`${styles.pill} ${value ? styles[value] ?? "" : ""}`}>{label(value)}</span>; }

function Progress({ value, title, unverified, verified = false }: { value: number | null; title: string; unverified?: boolean; verified?: boolean }) {
  const text = verifiedLabel(value, verified && unverified, progressText(value));
  return <div className={`${styles.progress} ${verified ? styles.verified : styles.reported} ${text === "Unavailable" ? styles.unavailable : ""}`}><span>{text}</span>
    {text !== "Unavailable" && <div className={styles.track} role="progressbar" aria-label={`${verified ? "Verified" : "Reported"} progress: ${title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value!} aria-valuetext={text}><span style={{ width: `${value}%` }} /></div>}
  </div>;
}

function ObjectiveRows({ row, open, controls, toggle, onView }: { row: ObjectiveRow; open: boolean; controls: string; toggle: () => void; onView?: Props["onView"] }) {
  return <>
    <tr><th scope="row" className={styles.titleCell}><strong>{row.title}</strong><small>{row.planTitle ?? "Plan unavailable"}</small></th>
      <td>{label(row.scope)}</td><td>{row.ownerName ?? "Unavailable"}</td><td><Pill value={row.status} /></td><td><Pill value={row.approval} /></td>
      <td><Progress value={row.reportedProgress} title={row.title} /></td><td><Progress value={row.verifiedProgress} title={row.title} unverified={row.unverified} verified /></td>
      <td><button type="button" aria-expanded={open} aria-controls={controls} aria-label={`${open ? "Hide" : "View"} summary: ${row.title}`} onClick={toggle}>{open ? "Hide" : "View"} summary</button></td></tr>
    {open && <tr><td colSpan={8}><section id={controls} className={styles.detail} aria-label={`Objective summary: ${row.title}`}>
      <h3>Objective summary</h3><p>{row.description || "No description provided."}</p>
      <dl>{[["Goal Plan", row.planTitle ?? "Unavailable"], ["Scope", label(row.scope)], ["Accountable owner", row.ownerName ?? "Unavailable"], ["Approval", label(row.approval)]].map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      {row.canViewDetails && <button type="button" disabled={!onView} title={!onView ? "Available in UI 06" : undefined} onClick={() => onView?.(row.id)}>View Goal Details{!onView ? " (UI 06)" : ""}</button>}
    </section></td></tr>}
  </>;
}
