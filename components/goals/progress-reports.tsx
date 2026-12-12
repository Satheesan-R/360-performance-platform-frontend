"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Group, Query, Report, ReportAdapter } from "./reports.types";
import { defaults, fmt, pageRows, scopes, statuses } from "./reports-utils";
import { useProgressReports } from "./use-progress-reports";
import styles from "./reports.module.css";
const alwaysCurrent = () => true;
interface Props { adapter: ReportAdapter; identityKey: string; refreshKey?: number; isCurrent?: () => boolean; onDetails: (id: string) => void; onHistory: (id: string) => void }
export function Progress({ label, value }: { label: string; value: number | null }) {
  return <div className={`${styles.progress} ${label === "Verified" ? styles.verified : styles.reported}`}><div><span>{label}</span><strong>{fmt(value)}</strong></div>
    {value !== null && <div className={styles.track} role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${value}%` }} /></div>}</div>;
}
function Groups({ title, groups }: { title: string; groups: Group[] }) {
  return <section className={styles.card}><h2>{title}</h2><p>Matching authorized Goals · means over available active/completed values</p><div className={styles.scroll} tabIndex={0} role="region" aria-label={title}><table><thead><tr><th>Group</th><th>Goals</th><th>Completed</th><th>Reported (n/N)</th><th>Verified (n/N)</th></tr></thead><tbody>{groups.map(g => <tr key={g.id ?? "unassigned"}><th scope="row">{g.title}</th><td>{g.summary.total}</td><td>{g.summary.completed}</td><td>{fmt(g.summary.reported.average)} ({g.summary.reported.available}/{g.summary.reported.eligible})</td><td>{fmt(g.summary.verified.average)} ({g.summary.verified.available}/{g.summary.verified.eligible})</td></tr>)}</tbody></table></div>{!groups.length && <p>No matching groups.</p>}</section>;
}
export default function ProgressReports(props: Props) { return <Workspace key={props.identityKey} {...props} />; }
function Workspace({ adapter, refreshKey = 0, isCurrent = alwaysCurrent, onDetails, onHistory }: Props) {
  const id = useId();
  const [draft, setDraft] = useState<Query>({ ...defaults }), [query, setQuery] = useState<Query>({ ...defaults });
  const [tab, setTab] = useState<"overview" | "groups" | "details">("overview"), [page, setPage] = useState(1);
  const controller = useProgressReports(adapter, query, refreshKey, isCurrent), { data: report, busy, error } = controller;
  const exportRef = useRef<AbortController | null>(null), exportLock = useRef(false);
  const [exportState, setExportState] = useState<{ key: string; busy?: boolean; error?: string; notice?: string } | null>(null);
  const exportKey = JSON.stringify([query, refreshKey]);
  const exporting = exportState?.key === exportKey && exportState.busy;
  function abortExport() { exportRef.current?.abort(); exportLock.current = false; }
  useLayoutEffect(() => () => { exportRef.current?.abort(); exportLock.current = false; }, [adapter, exportKey]);
  const options = report?.options ?? { plans: [], departments: [], teams: [] };
  function change(patch: Partial<Query>) { abortExport(); setExportState(null); setDraft(old => ({ ...old, ...patch })); }
  function apply(next: Query) { abortExport(); setExportState(null); setPage(1); setQuery({ ...next, search: next.search.trim() }); }
  async function exportReport() {
    if (!report?.canExport || busy || exportLock.current || !isCurrent()) return;
    const c = new AbortController(); exportRef.current = c; exportLock.current = true; setExportState({ key: exportKey, busy: true });
    try {
      const blob = await adapter.exportCsv({ ...query }, c.signal);
      if (c.signal.aborted || !isCurrent()) return;
      if (!(blob instanceof Blob) || !/^text\/csv(?:;|$)/i.test(blob.type) || blob.size > 10 * 1024 * 1024) throw Error("Invalid export");
      const url = URL.createObjectURL(blob);
      try { const a = document.createElement("a"); a.href = url; a.download = "goal-progress-report.csv"; document.body.append(a); a.click(); a.remove(); }
      finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
      setExportState({ key: exportKey, notice: "CSV downloaded from a fresh authorized read using the applied filters. Its per-row UTC timestamp may differ from this report." });
    } catch {
      if (!c.signal.aborted && isCurrent()) { setExportState({ key: exportKey, error: "Export unavailable. Access will be checked again when you request a new export." }); controller.retry(); }
    } finally { if (exportRef.current === c) exportLock.current = false; }
  }
  function navigate(goalId: string, kind: "details" | "history") {
    if (!isCurrent()) return;
    const row = report?.rows.find(r => r.id === goalId);
    if (row && (kind === "details" ? row.canViewDetails : row.canViewHistory)) (kind === "details" ? onDetails : onHistory)(goalId);
  }
  function choice(key: "planId" | "departmentId" | "teamId", label: string, items: Report["options"]["plans"]) {
    return <label htmlFor={`${id}-${key}`}>{label}<select id={`${id}-${key}`} name={key} value={draft[key]} onChange={e => change({ [key]: e.target.value })}><option value="">All authorized</option>{draft[key] && !items.some(v => v.id === draft[key]) && <option value={draft[key]}>Selected context unavailable</option>}{items.map(v => <option key={v.id} value={v.id}>{v.title}</option>)}</select></label>;
  }
  return <main className={styles.reports} aria-labelledby={`${id}-title`}>
    <p className={styles.crumb}>Goal &amp; OKR / Progress Reports</p>
    <header className={styles.between}><div><h1 id={`${id}-title`}>Progress Reports</h1><p>Analyze authorized Goal achievement and completion.</p></div><button className={styles.primary} disabled={!report?.canExport || busy || !!exporting} onClick={exportReport}>{exporting ? "Exporting…" : "Export CSV"}</button></header>
    <section className={styles.card} aria-label="Report filters"><form onSubmit={e => { e.preventDefault(); apply(draft); }}><div className={styles.filters}>
      {choice("planId", "Goal Plan", options.plans)}
      <label htmlFor={`${id}-scope`}>Scope<select id={`${id}-scope`} name="scope" value={draft.scope} onChange={e => change({ scope: e.target.value as Query["scope"] })}><option value="all">All scopes</option>{scopes.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
      <label htmlFor={`${id}-status`}>Lifecycle<select id={`${id}-status`} name="status" value={draft.status} onChange={e => change({ status: e.target.value as Query["status"] })}><option value="all">All statuses</option>{statuses.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
      {choice("departmentId", "Department", options.departments)}{choice("teamId", "Team", options.teams)}
      <label htmlFor={`${id}-search`}>Search Goals<input id={`${id}-search`} name="search" type="search" maxLength={160} placeholder="Title or owner" value={draft.search} onChange={e => change({ search: e.target.value })} /></label>
    </div><div className={styles.actions}><button type="submit" className={styles.primary}>Apply filters</button><button type="button" onClick={() => { setDraft({ ...defaults }); apply(defaults); }}>Reset</button><button type="button" onClick={() => { abortExport(); setExportState(null); setPage(1); controller.retry(); }}>Refresh report</button></div></form></section>
    {busy && <p role="status">Loading authorized report…</p>}{error && <p role="alert" className={styles.warning}>{error}</p>}
    {exportState?.key === exportKey && exportState.error && <p role="alert" className={styles.warning}>{exportState.error}</p>}
    {exportState?.key === exportKey && exportState.notice && <p role="status" className={styles.banner}>{exportState.notice}</p>}
    {report && <>
      <p className={styles.banner}>Shared Goal prototype · {report.summary.total} matching Goals · As of <time dateTime={report.asOf}>{report.asOf} (UTC)</time> · Export uses applied filters and a fresh authorized read.</p>
      {!report.canExport && <p className={styles.small}>Export permission is unavailable. Viewing a report does not grant export access.</p>}
      {JSON.stringify(draft) !== JSON.stringify(query) && <p role="status">Filters have unapplied changes. The report and export still use the applied filters.</p>}
      <div className={styles.metrics} aria-label="Report summary">{[["Matching Goals", report.summary.total], ["Active", report.summary.active], ["Completed", report.summary.completed], ["Completion rate", fmt(report.summary.completionRate)]].map(([label, value]) => <section className={styles.card} key={label}><span>{label}</span><strong>{value}</strong></section>)}</div>
      <div className={styles.actions} role="group" aria-label="Report views">{(["overview", "groups", "details"] as const).map(t => <button key={t} aria-pressed={tab === t} className={tab === t ? styles.primary : ""} onClick={() => { setTab(t); setPage(1); }}>{t === "groups" ? "Department & team" : t === "details" ? "Goal details" : "Overview"}</button>)}</div>
      {!report.rows.length && <p role="status" className={styles.banner}>No matching authorized Goals. Change or reset the filters.</p>}
      {tab === "overview" && <><div className={styles.columns}>
        <section className={styles.card}><h2>Reported vs verified progress</h2><Progress label="Reported" value={report.summary.reported.average} /><p className={styles.small}>{report.summary.reported.available}/{report.summary.reported.eligible} eligible Goals with values</p><Progress label="Verified" value={report.summary.verified.average} /><p className={styles.small}>{report.summary.verified.available}/{report.summary.verified.eligible} eligible Goals with values</p><p>{report.summary.verificationIncomplete} incomplete · {report.summary.verificationUnknown} unknown verification state</p><p>Means: active and completed Goals only. Missing values are excluded per channel.</p></section>
        <section className={styles.card}><h2>Lifecycle breakdown</h2>{statuses.map(s => <div className={styles.progress} key={s}><div><span>{s}</span><strong>{report.summary[s]}</strong></div><div className={styles.track}><i className={s === "completed" ? styles.teal : s === "active" ? "" : styles.neutral} style={{ width: `${report.summary.total ? report.summary[s] / report.summary.total * 100 : 0}%` }} /></div></div>)}<p className={styles.small}>Completion rate = completed / (active + completed). An Active Goal at 100% remains Active.</p></section>
      </div><section className={styles.card}><h2>Scope comparison</h2>{report.scopes.map(g => <div className={styles.scope} key={g.id}><strong>{g.title} <small>({g.summary.total})</small></strong><div><Progress label="Reported" value={g.summary.reported.average} /><small>{g.summary.reported.available}/{g.summary.reported.eligible} eligible</small></div><div><Progress label="Verified" value={g.summary.verified.average} /><small>{g.summary.verified.available}/{g.summary.verified.eligible} eligible</small></div></div>)}</section></>}
      {tab === "groups" && <><Groups title="Department summary" groups={report.departments} /><Groups title="Team summary" groups={report.teams} /><p className={styles.banner}>Group membership uses authorized explicit Goal context. Unassigned / unavailable is not inferred from the owner. Department and team totals are separate dimensions.</p></>}
      {tab === "details" && <section className={styles.card}><h2>Detailed Goal report</h2><div className={styles.scroll} tabIndex={0} role="region" aria-label="Detailed Goal report"><table><thead><tr>{["Goal / Owner", "Plan", "Scope", "Lifecycle", "Reported", "Verified", "Actions"].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{pageRows(report.rows, page).map(row => <tr key={row.id}><th scope="row">{row.title}<small>{row.ownerName ?? "Unavailable"}</small></th><td>{row.planTitle}</td><td>{row.scope}</td><td><span className={styles.chip}>{row.status}</span></td><td className={styles.reported}>{fmt(row.reportedProgress)}</td><td className={styles.verified}>{fmt(row.verifiedProgress)}<small>{row.verificationIncomplete === null ? "Verification state unknown" : row.verificationIncomplete ? "Incomplete" : "Complete"}</small></td><td><div className={styles.actions}>{row.canViewDetails && <button onClick={() => navigate(row.id, "details")}>Details</button>}{row.canViewHistory && <button onClick={() => navigate(row.id, "history")}>History</button>}</div></td></tr>)}</tbody></table></div><nav className={styles.actions} aria-label="Report pages"><button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil(report.rows.length / 8))}</span><button disabled={page * 8 >= report.rows.length} onClick={() => setPage(p => p + 1)}>Next</button></nav></section>}
      <section className={`${styles.card} ${styles.note}`}><h2>Reporting and review boundary</h2><p>These descriptive Goal-level means may include aligned parents and children. They are not another hierarchical roll-up or employee ratings. Performance Review publication requires a separate authorized integration.</p></section>
    </>}
  </main>;
}
