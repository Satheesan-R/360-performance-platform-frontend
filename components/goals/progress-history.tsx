"use client";
import { useCallback, useId, useMemo, useState } from "react";
import type { Filters, HistoryAdapter, HistorySource } from "./history.types";
import { defaults, format, goalOptions, labels, queryFor, title } from "./history-utils";
import { useHistoryOptions, useProgressHistory } from "./use-progress-history";
import HistoryDetail from "./history-detail";
import styles from "./history.module.css";
interface Props { adapter: HistoryAdapter; identityKey: string; initialGoalId?: string; isCurrent: () => boolean; onSource?: (source: HistorySource) => void }
export default function ProgressHistory(props: Props) { return <HistoryWorkspace key={JSON.stringify([props.identityKey, props.initialGoalId])} {...props} />; }
export function HistoryWorkspace({ adapter, initialGoalId = "", isCurrent, onSource }: Props) {
  const id = useId(), [reload, setReload] = useState(0), [context, setContext] = useState({ plan: "", scope: "", search: "", goalId: initialGoalId });
  const [filters, setFilters] = useState<Filters>({ ...defaults }), [applied, setApplied] = useState<Filters>({ ...defaults }), [filterError, setFilterError] = useState("");
  const [selection, setSelection] = useState<{ id: string; key: string } | null>(null);
  const options = useHistoryOptions(adapter, isCurrent, reload), query = useMemo(() => queryFor(applied), [applied]);
  const goalId = options?.data?.goals.some(g => g.id === context.goalId) ? context.goalId : "";
  const c = useProgressHistory(adapter, goalId, query, reload, isCurrent);
  const catalog = c.error ? [] : c.options?.goals ?? options?.data?.goals ?? [];
  const choices = goalOptions(catalog, context.plan, context.scope, context.search), plans = [...new Map(catalog.map(g => [g.planId, g.planTitle])).entries()];
  const key = JSON.stringify([goalId, applied, reload]), current = selection?.key === key ? c.events.find(e => e.id === selection.id) : c.events[0];
  const reloadHistory = useCallback(() => { setSelection(null); setReload(n => n + 1); }, []);
  function changeContext(patch: Partial<typeof context>) { setSelection(null); setContext(old => ({ ...old, ...patch, ...("goalId" in patch ? {} : { goalId: "" }) })); }
  return <main className={styles.workspace} aria-labelledby={`${id}-title`}>
    <small>Goal &amp; OKR / Progress History</small><header className={styles.between}><div><h1 id={`${id}-title`}>Progress History</h1><p>Explore recorded Goal milestones, measurements and independent decisions.</p></div><button type="button" onClick={reloadHistory}>Reload history</button></header>
    <section className={styles.card} aria-label="History filters"><div className={styles.filters}>
      <label htmlFor={`${id}-plan`}>Goal Plan<select name="planId" id={`${id}-plan`} value={context.plan} onChange={e => changeContext({ plan: e.target.value })}><option value="">All authorized Plans</option>{plans.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label htmlFor={`${id}-scope`}>Scope<select name="scope" id={`${id}-scope`} value={context.scope} onChange={e => changeContext({ scope: e.target.value })}><option value="">All scopes</option>{["organization", "department", "team", "individual"].map(s => <option key={s} value={s}>{title(s)}</option>)}</select></label>
      <label htmlFor={`${id}-search`}>Find Goal<input name="search" id={`${id}-search`} type="search" maxLength={160} placeholder="Title or owner" value={context.search} onChange={e => changeContext({ search: e.target.value })} /></label>
      <label htmlFor={`${id}-goal`}>Goal<select name="goalId" id={`${id}-goal`} value={goalId} onChange={e => changeContext({ goalId: e.target.value })}><option value="">Select an authorized Goal</option>{choices.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}</select></label>
    </div><form className={styles.filters} onSubmit={e => { e.preventDefault(); try { queryFor(filters); setFilterError(""); setSelection(null); setApplied({ ...filters }); } catch { setFilterError("Enter a valid inclusive UTC date interval."); } }}>
      <label htmlFor={`${id}-category`}>Event category<select id={`${id}-category`} name="category" value={filters.category} onChange={e => setFilters(old => ({ ...old, category: e.target.value as Filters["category"] }))}><option value="all">All events</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label htmlFor={`${id}-from`}>From (UTC)<input id={`${id}-from`} name="from" type="date" value={filters.from} onChange={e => setFilters(old => ({ ...old, from: e.target.value }))} /></label>
      <label htmlFor={`${id}-to`}>To (UTC)<input id={`${id}-to`} name="to" type="date" value={filters.to} onChange={e => setFilters(old => ({ ...old, to: e.target.value }))} /></label>
      <div className={styles.buttons}><button className={styles.primary} type="submit">Apply filters</button><button type="button" onClick={() => { setFilters({ ...defaults }); setApplied({ ...defaults }); setContext({ plan: "", scope: "", search: "", goalId: "" }); setSelection(null); setFilterError(""); }}>Reset</button></div>
    </form>{filterError && <p role="alert" className={styles.warning}>{filterError}</p>}{JSON.stringify(filters) !== JSON.stringify(applied) && <p role="status">The timeline uses the last applied category and UTC dates.</p>}</section>
    {!options && <p role="status">Loading authorized Goals…</p>}
    {(options?.error || c.error) && <section className={styles.card}><p role="alert">{c.error ?? options?.error}</p><button type="button" onClick={reloadHistory}>Retry authorized history</button></section>}
    {options?.data && !options.data.available && <p role="status">Trusted history capabilities are unavailable. No history metadata is exposed.</p>}
    {options?.data?.available && !goalId && !c.error && <p role="status">{context.goalId ? "Selected Goal is unavailable or unauthorized." : choices.length ? "Select an authorized Goal to review history." : "No authorized Goals match these filters."}</p>}
    {c.page && <section className={styles.card}><div className={styles.between}><div><h2>{c.page.goal.title}</h2><p>{c.page.goal.planTitle} · {c.page.goal.scope} · {c.page.goal.ownerName ?? "Owner unavailable"}</p></div><span className={styles.tag}>Read-only history</span></div><p className={c.page.coverage !== "complete" ? styles.warning : ""}>History coverage {c.page.coverage}{c.page.coverage === "complete" ? " · Authorized recorded events, newest first." : " — earlier events or snapshots may not be available."}</p></section>}
    {goalId && <div className={styles.columns}><section className={styles.card} aria-label="Historical timeline"><div className={styles.between}><h2>Timeline</h2><small>{c.events.length} events loaded</small></div>
      {c.events.map(e => <button key={e.id} type="button" className={`${styles.event} ${e.id === current?.id ? styles.selected : ""}`} aria-pressed={e.id === current?.id} onClick={() => setSelection({ id: e.id, key })}><small>#{e.sequence} · {new Date(e.occurredAt).toISOString().slice(0, 10)} UTC · {labels[e.category]}</small><strong>{title(e.type)}</strong><span>{e.actorName ?? "Actor unavailable"}{e.progress ? ` · ${format(e.progress.after.reported)} / ${format(e.progress.after.verified)}` : ""}</span></button>)}
      {(c.loading || c.busy) && <p role="status">Loading history…</p>}{c.page && !c.events.length && !c.busy && <p>No authorized recorded events match these filters.</p>}
      {c.page?.nextBeforeSequence !== null && c.page && <button type="button" disabled={c.busy} onClick={() => void c.more()}>Load older events</button>}
    </section>{current ? <HistoryDetail event={current} onSource={onSource} /> : <section className={styles.card}><h2>Event details</h2><p>Select a historical event.</p></section>}</div>}
  </main>;
}
