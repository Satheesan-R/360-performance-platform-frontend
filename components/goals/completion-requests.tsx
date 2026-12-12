"use client";
import { useId, useState } from "react";
import type { Adapter, GoalRow, RequestRow, Snapshot, Result } from "./completion.types";
import { useCompletion } from "./use-completion";
import CompletionRequestForm from "./completion-request-form";
import CompletionReviewForm from "./completion-review-form";
import { formatProgress } from "./overview-utils";
import { modes } from "./aggregation-validation";
import styles from "./completion.module.css";
interface Props { adapter: Adapter; identityKey: string; employeeId: string; initialGoalId?: string; initialRequestId?: string; refreshKey?: number; isCurrent: () => boolean }
type Choice = { kind: "goal"; row: GoalRow } | { kind: "request"; row: RequestRow };
type Selection = Choice & { revision: number };
export default function CompletionRequests(props: Props) { return <Workspace key={JSON.stringify([props.identityKey, props.employeeId, props.initialGoalId, props.initialRequestId])} {...props} />; }
export function Workspace({ adapter, employeeId, initialGoalId = "", initialRequestId = "", refreshKey = 0, isCurrent }: Props) {
  const id = useId();
  const controller = useCompletion(adapter, employeeId, refreshKey, isCurrent), w = controller.data;
  const [tab, setTab] = useState<"mine" | "inbox" | "history">(initialRequestId ? "history" : "mine"), [search, setSearch] = useState(""), [planId, setPlanId] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const match = (r: { title: string; ownerName: string; planId: string }) => (!planId || planId === r.planId) && `${r.title} ${r.ownerName}`.toLowerCase().includes(search.trim().toLowerCase());
  const requests = w?.requests.filter(r => tab === "history" ? r.status !== "pending" : tab === "inbox" ? r.status === "pending" && r.canDecide : r.ownerId === employeeId) ?? [];
  const selected = selection ?? (initialRequestId ? w?.requests.find(r => r.id === initialRequestId) ? { kind: "request" as const, row: w.requests.find(r => r.id === initialRequestId)! } : null : w?.goals.find(g => g.id === initialGoalId) ? { kind: "goal" as const, row: w.goals.find(g => g.id === initialGoalId)! } : null);
  const live = selected?.kind === "goal" ? w?.goals.find(g => g.id === selected.row.id) : selected ? w?.requests.find(r => r.id === selected.row.id) : undefined;
  const stale = !!selection && (selection.revision !== refreshKey || !live || JSON.stringify(live) !== JSON.stringify(selection.row));
  function choose(value: Choice) { if (!busy) { setSelection({ ...structuredClone(value), revision: refreshKey }); setNotice(""); } }
  function reset(action: () => void) { if (!busy && (!selection || window.confirm("Leave this completion review? Unsaved inputs will be discarded."))) { setSelection(null); action(); } }
  async function saved(r: Result) { await controller.refresh(); if (!isCurrent()) return; setNotice(r.requestStatus === "pending" ? "Request saved. Goal remains Active." : r.requestStatus === "confirmed" ? "Independent confirmation recorded. Goal is Completed." : "Rejection recorded. Goal remains Active; the owner may submit a new eligible request."); setSelection(null); if (r.requestStatus !== "pending") setTab("history"); }
  const formProps = { adapter, employeeId, stale, isCurrent, onBusy: setBusy, onSaved: saved, onClose: () => { setSelection(null); controller.retry(); } };
  return <main className={styles.workspace} aria-labelledby="completion-title">
    <p className={styles.crumb}>Goal &amp; OKR / Completion Requests</p><h1 id="completion-title">Completion Requests</h1><p>Request and independently confirm verified outcomes.</p>
    <div className={styles.metrics} aria-label="Completion summary">{[["Pending decisions", w?.requests.filter(r => r.status === "pending" && r.canDecide).length], ["Eligible own Goals", w?.goals.filter(g => g.canRequest).length], ["My pending requests", w?.requests.filter(r => r.status === "pending" && r.ownerId === employeeId).length], ["Confirmed history", w?.requests.filter(r => r.status === "confirmed").length]].map(([label, count]) => <section className={styles.card} key={label}><small>{label}</small><strong>{w?.available ? count : controller.loading ? "…" : "Unavailable"}</strong></section>)}</div>
    <section className={`${styles.card} ${styles.filters}`} aria-label="Completion filters"><div className={styles.tabs}>{[["mine", "My Goals & requests"], ["inbox", "Pending decisions"], ["history", "History"]].map(([value, label]) => <button key={value} type="button" aria-pressed={tab === value} className={tab === value ? styles.primary : ""} disabled={busy} onClick={() => reset(() => setTab(value as typeof tab))}>{label}</button>)}</div>
      <label htmlFor={`${id}-search`}>Search Goal title or owner<input id={`${id}-search`} type="search" name="search" maxLength={160} value={search} disabled={busy} onChange={e => reset(() => setSearch(e.target.value))} placeholder="Goal title or owner" /></label>
      <label htmlFor={`${id}-plan`}>Goal Plan<select id={`${id}-plan`} name="planId" value={planId} disabled={busy} onChange={e => reset(() => setPlanId(e.target.value))}><option value="">All Plans</option>{w?.plans.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      <button type="button" disabled={busy} onClick={() => reset(() => { setSearch(""); setPlanId(""); })}>Clear filters</button>
    </section>
    {notice && <p role="status" className={styles.success}>{notice}</p>}
    {controller.loading && <p role="status">Loading completion workspace…</p>}
    {controller.error && <section className={styles.card}><p role="alert">{controller.error}</p><button type="button" disabled={busy} onClick={controller.retry}>Retry loading</button></section>}
    {w && !w.available && <p role="status">Trusted completion assignments and proof capabilities are unavailable. Read-only information is shown.</p>}
    {initialGoalId && w && !w.goals.some(g => g.id === initialGoalId) && !w.requests.some(r => r.goalId === initialGoalId) && <p role="status">Selected Goal is unavailable or unauthorized.</p>}
    {initialRequestId && w && !w.requests.some(r => r.id === initialRequestId) && <p role="status">Selected completion request is unavailable or unauthorized.</p>}
    <div className={styles.columns}>
      {w && <section className={styles.card} aria-label="Completion records"><h2>{tab === "mine" ? "My Goals & requests" : tab === "inbox" ? "Pending decisions" : "Completion history"}</h2>
        {tab === "mine" && w.goals.filter(match).map(g => <article key={g.id} className={`${styles.record} ${selected?.kind === "goal" && selected.row.id === g.id ? styles.selected : ""}`}><small>{g.status} · {g.planTitle}</small><h3>{g.title}</h3><p>{g.ownerName}</p><Progress reported={g.reportedProgress} verified={g.verifiedProgress} /><span className={styles.badge}>{g.currentRequestId ? "Request pending" : g.canRequest ? "Ready to request" : "Read only / blocked"}</span><button type="button" disabled={busy} onClick={() => choose({ kind: "goal", row: g })}>Review readiness</button></article>)}
        {requests.filter(match).map(r => <article key={r.id} className={`${styles.record} ${selected?.kind === "request" && selected.row.id === r.id ? styles.selected : ""}`}><small>{r.id} · Version {r.snapshot.version}</small><span className={styles.badge}>{r.status}</span><h3>{r.title}</h3><p>{r.ownerName} · {r.planTitle}</p><button type="button" disabled={busy} onClick={() => choose({ kind: "request", row: r })}>Review request</button></article>)}
        {!requests.filter(match).length && (tab !== "mine" || !w.goals.filter(match).length) && <p>No matching authorized {tab === "mine" ? "Goals or requests" : "completion records"}.</p>}
      </section>}
      {selected && <section className={styles.card} aria-label={selected.kind === "goal" ? "Completion readiness" : "Exact completion request"}>
        <div className={styles.between}><h2>{selected.kind === "goal" ? "Completion readiness" : "Exact completion request"}</h2><span className={styles.badge}>{selected.kind === "goal" ? selected.row.canRequest ? "Eligible" : "Read only / blocked" : selected.row.status}</span></div>
        <h3>{selected.row.title}</h3><p>{selected.row.ownerName} · {selected.row.planTitle}</p><p>Business version {selected.row.snapshot.version ?? "Unavailable"} · {selected.row.snapshot.aggregationMode ? modes[selected.row.snapshot.aggregationMode] : "Aggregation unavailable"}</p>
        {selected.kind === "request" && <><p>Request {selected.row.id} · Assigned superior: {selected.row.approverName}</p><p>Requested: {selected.row.requestedAt}</p><p>Owner note: {selected.row.reason || "None"}</p>{selected.row.stale && <p role="alert" className={styles.error}>Submitted proof is stale. Confirmation is blocked; an authorized superior may reject using current revisions.</p>}</>}
        <Proof snapshot={stale ? { ...selected.row.snapshot, restricted: true, configuration: null, measurements: [], children: [], checks: selected.row.snapshot.checks.map(c => ({ ...c, ok: false, detail: "Reload to review currently authorized proof." })) } : selected.row.snapshot} />
        {selected.kind === "goal" ? selection?.kind === "goal" ? <CompletionRequestForm key={`goal-${selected.row.id}`} {...formProps} goal={selected.row} /> : selected.row.canRequest ? <button type="button" disabled={busy} onClick={() => choose(selected)}>Review verified targets</button> : <p>Completion request unavailable. Review the checks and trusted owner capability.</p> : selected.row.status === "pending" && selected.row.canDecide && selection?.kind === "request" ? <CompletionReviewForm key={selected.row.id} {...formProps} request={selected.row} /> : selected.row.status === "pending" && selected.row.canDecide ? <button type="button" disabled={busy} onClick={() => choose(selected)}>Review this exact request</button> : <p>Decision: {selected.row.status} · {selected.row.decisionReason || "No decision reason recorded"} · {selected.row.decidedAt ?? "Awaiting independent review"}</p>}
      </section>}
    </div>
  </main>;
}
function Progress({ reported, verified }: { reported: number | null; verified: number | null }) { return <div className={styles.progress}>{[["Reported", reported], ["Verified", verified]].map(([label, n]) => <div key={label}><span>{label} progress <b>{formatProgress(n as number | null)}</b></span>{typeof n === "number" && <progress aria-label={`${label} Goal progress`} className={label === "Verified" ? styles.teal : ""} max={100} value={n} />}</div>)}</div>; }
export function Proof({ snapshot: s }: { snapshot: Snapshot }) { return <>
  {s.restricted && <p role="alert">Proof is unavailable to your account. Restricted child and evidence information is withheld.</p>}
  {s.configuration && <p>Contribution shares: own {s.configuration.ownShareBps / 100}% · children {s.configuration.childShareBps / 100}%</p>}
  {!s.restricted && <><h3>Submitted proof</h3>{s.measurements.map((m, i) => <article className={styles.record} key={i}><h3>{m.label}</h3><p>{m.type} · Baseline {m.baseline} · Target {m.target} {m.unit}</p><p>{m.accepted ? "Verified actual" : "Effective reported actual"} {m.actual ?? "Unavailable"} / target {m.target} {m.unit} · {m.accepted ? "Accepted" : "Not independently verified"} · Sequence {m.sequence ?? "Unavailable"}</p><p>Evidence {m.evidenceRequired ? "required" : "optional"}</p>{m.evidenceLinks.map(link => <p key={link}><a href={link} target="_blank" rel="noopener noreferrer">{link}</a></p>)}</article>)}{s.children.map(ch => <article key={ch.id} className={styles.record}><h3>{ch.title}</h3><p>{ch.status} · Retained contribution weight {ch.weightBps / 100}% · Independent completion {ch.completionId ?? "Unavailable"}</p>{ch.status === "cancelled" && <p className={styles.error}>Cancelled contributor blocks completion. Weight is not redistributed.</p>}</article>)}</>}
  <ul className={styles.checks}>{s.checks.map(c => <li key={c.id}><strong className={c.ok ? styles.success : styles.warning}>{c.ok ? "✓" : "×"} {c.label}</strong><p>{c.detail}</p></li>)}</ul>
</>; }
