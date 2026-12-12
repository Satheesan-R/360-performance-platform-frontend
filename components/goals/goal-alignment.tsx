"use client";
import { verifiedLabel } from "./overview-utils";

import { useEffect, useId, useMemo, useState } from "react";
import type { AlignmentAdapter, AlignmentData, AlignmentFilters, AlignmentNode } from "./alignment.types";
import { AlignmentError } from "./alignment.types";
import { buildTree, emptyFilters, progressLabel } from "./alignment-tree";
import styles from "./alignment.module.css";

const names = { organization: "Organization", department: "Department", team: "Team", individual: "Individual" };
const modes = { own_key_results: "Own Key Results", children_only: "Children Only", blended: "Blended" };
const alignments = { root: "Organization root", aligned: "Aligned", standalone: "Standalone", unavailable: "Parent unavailable", invalid: "Alignment data issue" };
interface Props {
  adapter: AlignmentAdapter; identityKey: string; refreshKey?: number; onView?: (id: string) => void;
}
interface Result { adapter: AlignmentAdapter; plan: string | null; retry: number; refreshKey: number; data?: AlignmentData; error?: string; plans?: AlignmentData["plans"] }

export default function GoalAlignment(props: Props) { return <AlignmentWorkspace key={props.identityKey} {...props} />; }
export function AlignmentWorkspace({ adapter, refreshKey = 0, onView }: Props) {
  const id = useId();
  const [plan, setPlan] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(0);
  const [filters, setFilters] = useState<AlignmentFilters>({ ...emptyFilters });
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const current = result?.adapter === adapter && result.plan === plan && result.retry === retry && result.refreshKey === refreshKey ? result : null;
  const data = current?.data;
  // Only retain previously authorized selector choices from this same adapter.
  const plans = data?.plans ?? (result?.adapter === adapter ? result.data?.plans ?? result.plans : undefined) ?? [];
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => { controller.signal.throwIfAborted(); return adapter.get(plan, controller.signal); }).then(value => {
      if (controller.signal.aborted) return;
      if (plan !== null && value?.planId !== plan) throw new AlignmentError("INVALID_HIERARCHY", "Mismatched Plan response");
      try { buildTree(value); } catch { throw new AlignmentError("INVALID_HIERARCHY", "Invalid hierarchy response"); }
      setResult({ adapter, plan, retry, refreshKey, data: value });
    }).catch(cause => {
      if (controller.signal.aborted) return;
      const code = (cause as { code?: string })?.code;
      const message = code === "HIERARCHY_LIMIT" || code === "INCOMPLETE_HIERARCHY" ? "The complete hierarchy could not be loaded. No partial tree is shown." :
        code === "INVALID_HIERARCHY" ? "Alignment data is inconsistent. No hierarchy was rendered." :
        code === "PLAN_UNAVAILABLE" ? "Goal Plan unavailable. Select an authorized Plan or retry." :
        code === "UNAUTHENTICATED" || code === "FORBIDDEN" ? "You do not have access to this alignment workspace." : "Unable to load authorized alignment. Please try again.";
      setResult(previous => ({ adapter, plan, retry, refreshKey, error: message,
        plans: previous?.adapter === adapter ? previous.data?.plans ?? previous.plans : undefined }));
    });
    return () => controller.abort();
  }, [adapter, plan, retry, refreshKey]);
  const built = useMemo(() => data ? buildTree(data, filters) : null, [data, filters]);
  const filtering = filters.search.trim() !== "" || filters.scope !== "all" || filters.status !== "all";
  function changePlan(value: string) {
    setPlan(value); setFilters({ ...emptyFilters }); setCollapsed(new Set());
  }
  function toggle(goalId: string) {
    if (filtering) return;
    setCollapsed(old => { const next = new Set(old); if (next.has(goalId)) next.delete(goalId); else next.add(goalId); return next; });
  }
  return <main className={styles.alignment} aria-labelledby={`${id}-title`}>
    <header><p className={styles.crumb}>Goal &amp; OKR / Goal Alignment</p><h1 id={`${id}-title`}>Goal Alignment</h1><p>Explore how objectives connect across the organization.</p></header>
    <section className={`${styles.card} ${styles.filters}`} aria-label="Alignment filters">
      <label htmlFor={`${id}-plan`}>Goal Plan<select id={`${id}-plan`} name="planId" value={plan ?? data?.planId ?? ""} disabled={!plans.length} onChange={event => changePlan(event.target.value)}>
        {!plans.length && <option value="">{!current ? "Loading authorized Plans…" : data ? "No authorized Plans" : "Plans unavailable"}</option>}
        {plan === null && !data && plans.length > 0 && <option value="">Select Goal Plan</option>}
        {plan && !plans.some(item => item.id === plan) && <option value={plan}>Selected Plan unavailable</option>}
        {plans.map(item => <option key={item.id} value={item.id}>{item.title} ({item.status})</option>)}
      </select></label>
      <label htmlFor={`${id}-search`}>Search title or owner<input id={`${id}-search`} name="search" type="search" maxLength={120} placeholder="Search objectives…" value={filters.search} onChange={event => setFilters(old => ({ ...old, search: event.target.value }))} /></label>
      <label htmlFor={`${id}-scope`}>Scope<select id={`${id}-scope`} name="scope" value={filters.scope} onChange={event => setFilters(old => ({ ...old, scope: event.target.value as AlignmentFilters["scope"] }))}>
        <option value="all">All scopes</option>{Object.entries(names).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
      </select></label>
      <label htmlFor={`${id}-status`}>Lifecycle<select id={`${id}-status`} name="status" value={filters.status} onChange={event => setFilters(old => ({ ...old, status: event.target.value as AlignmentFilters["status"] }))}>
        <option value="all">All statuses</option>{["draft", "active", "completed", "cancelled"].map(value => <option key={value} value={value}>{label(value)}</option>)}
      </select></label>
      <button type="button" onClick={() => setFilters({ ...emptyFilters })}>Clear filters</button>
    </section>
    <div className={styles.counts} aria-label="Selected Plan scope counts">{Object.entries(names).map(([scope, name]) => <section key={scope} className={styles.card}>
      <span>{name}</span><strong>{built ? built.scopeCounts[scope as keyof typeof names] : current?.error ? "Unavailable" : "…"}</strong>
    </section>)}</div>
    {!current ? <section className={styles.card} aria-busy="true"><p role="status">Loading alignment…</p></section> : current.error ? <section className={styles.card}>
      <p role="alert">{current.error}</p><button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
    </section> : built && data ? <>
      <section className={`${styles.card} ${styles.tools}`} aria-label="Alignment display controls"><span role="status">{built.matchingCount} matching · {built.renderedCount} in filtered tree</span>
        <button type="button" disabled={filtering || !data.goals.length} onClick={() => setCollapsed(new Set())}>Expand all</button>
        <button type="button" disabled={filtering || !data.goals.length} onClick={() => setCollapsed(new Set(data.goals.map(goal => goal.id)))}>Collapse all</button>
      </section>
      <p className={styles.note}>Alignment does not automatically aggregate progress. Only authorized Goals and visible parent links are shown.</p>
      {built.integrityCount > 0 && <p role="status" className={styles.warning}>Some visible Goals have invalid alignment. Their invalid links are omitted and the Goals appear in separate branches. Stored relationships have not changed.</p>}
      {built.roots.length > 0 ? <ul className={styles.roots} aria-label="Goal alignment tree">{built.roots.map(node => <Branch key={node.goal.id} {...{ node, collapsed, toggle, onView, filtering }} prefix={id} />)}</ul> :
        <section className={styles.card}><p>{!data.plans.length ? "No authorized Goal Plans are available." : !data.goals.length ? "No authorized Goals in this Plan." : "No matching authorized Goals."}</p></section>}
    </> : null}
  </main>;
}
function Branch({ node, collapsed, toggle, onView, filtering, prefix }: {
  node: AlignmentNode; collapsed: Set<string>; toggle: (id: string) => void; onView?: (id: string) => void; filtering: boolean; prefix: string;
}) {
  const goal = node.goal, open = filtering || !collapsed.has(goal.id);
  const nodeId = `${prefix}-${encodeURIComponent(goal.id)}`;
  return <li><article className={`${styles.node} ${node.contextOnly ? styles.context : ""}`} aria-labelledby={`${nodeId}-title`} data-goal-id={goal.id}>
    <div className={styles.head}><div className={styles.nodeTitle}>
      {node.children.length > 0 ? <button type="button" className={styles.toggle} aria-label={`${open ? "Collapse" : "Expand"} ${goal.title}`} aria-expanded={open} aria-controls={`${nodeId}-children`} disabled={filtering} onClick={() => toggle(goal.id)}>{open ? "−" : "+"}</button> : <span className={styles.leaf} aria-hidden="true">•</span>}
      <div><small>{names[goal.scope]} · {alignments[goal.alignment]}{node.contextOnly ? " · Context only" : ""}</small><h2 id={`${nodeId}-title`}>{goal.title}</h2><span>{goal.ownerName ?? "Owner unavailable"}</span></div>
    </div><span className={styles.status}>{label(goal.status)}</span></div>
    <p className={styles.meta}>Approval: {label(goal.approval)} · {goal.aggregationMode ? modes[goal.aggregationMode] : "Aggregation unavailable"}</p>
    <div className={styles.bottom}><Progress name="Reported" value={goal.reportedProgress} title={goal.title} /><Progress name="Verified" value={goal.verifiedProgress} title={goal.title} unverified={goal.unverified} />
      <button type="button" disabled={goal.canViewDetails !== true || !onView} aria-label={`View Objective: ${goal.title}`} onClick={() => { if (goal.canViewDetails === true) onView?.(goal.id); }}>View Objective</button>
    </div>
  </article>{node.children.length > 0 && <ul id={`${nodeId}-children`} className={styles.children} hidden={!open}>{node.children.map(child => <Branch key={child.goal.id} node={child} {...{ collapsed, toggle, onView, filtering, prefix }} />)}</ul>}</li>;
}
const label = (value: string | null) => value ? value.replaceAll("_", " ").replace(/^./, first => first.toUpperCase()) : "Unavailable";
function Progress({ name, value, title, unverified }: { name: "Reported" | "Verified"; value: number | null; title: string; unverified?: boolean }) {
  const text = verifiedLabel(value, name === "Verified" && unverified, progressLabel(value));
  return <div className={`${styles.progress} ${name === "Verified" ? styles.verified : ""}`}><span>{name}<strong>{text}</strong></span>
    {text !== "Unavailable" && <div className={styles.track} role="progressbar" aria-label={`${name} progress: ${title}`} aria-valuenow={value!} aria-valuemin={0} aria-valuemax={100} aria-valuetext={text}><div style={{ width: `${value}%` }} /></div>}
  </div>;
}
