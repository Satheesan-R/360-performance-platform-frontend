"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ApprovalAdapter, Decision, Submission } from "./approvals.types";
import { decisionError } from "./approval-validation";
import { useGoalApprovals } from "./use-goal-approvals";
import GoalApprovalActions from "./goal-approval-actions";
import styles from "./approvals.module.css";

interface Props {
  adapter: ApprovalAdapter; identityKey: string; employeeId: string; refreshKey?: number; initialSubmissionId?: string;
  isCurrent?: () => boolean; onViewGoal?: (id: string) => void; onMyGoals?: () => void;
}
const human = (s: string | null) => s ? s.replaceAll("_", " ").replace(/^./, c => c.toUpperCase()) : "Unavailable";
export default function GoalApprovals(props: Props) { return <WorkspaceView key={JSON.stringify([props.identityKey, props.employeeId])} {...props} />; }
export function WorkspaceView({ adapter, employeeId, refreshKey, initialSubmissionId, isCurrent, onViewGoal, onMyGoals }: Props) {
  const c = useGoalApprovals(adapter, employeeId, refreshKey, isCurrent), id = useId();
  const [chosenTab, setTab] = useState<"inbox" | "mine" | "history" | null>(null), [search, setSearch] = useState(""), [planId, setPlanId] = useState("");
  const [selected, setSelected] = useState<{ submission: Submission; source: typeof c.data } | null | undefined>(undefined);
  const review = useRef<HTMLHeadingElement>(null);
  const w = c.data, initial = w?.submissions.find(s => s.id === initialSubmissionId);
  const s = selected === undefined ? initial ?? null : selected && selected.source === w ? selected.submission : null;
  const tab = chosenTab ?? (initial ? initial.status !== "pending" ? "history" : initial.canDecide ? "inbox" : "mine" : "inbox");
  useEffect(() => { if (s) review.current?.focus(); }, [s]);
  const inbox = w?.submissions.filter(s => s.canDecide && s.status === "pending") ?? [];
  const history = w?.submissions.filter(s => s.status !== "pending") ?? [];
  const plans = new Map<string, string>();
  w?.myGoals.forEach(g => plans.set(g.planId, g.planTitle)); w?.submissions.forEach(s => plans.set(s.snapshot.planId, s.snapshot.planTitle));
  const match = (title: string, plan: string) => title.toLowerCase().includes(search.trim().toLowerCase()) && (!planId || plan === planId);
  const rows = (tab === "inbox" ? inbox : history).filter(s => match(s.snapshot.title, s.snapshot.planId));
  const counts = [["Pending decisions", inbox.length], ["My pending submissions", w?.historyAvailable ? w.submissions.filter(s => s.status === "pending" && s.ownerId === employeeId).length : null],
    ["My approved drafts", w?.myGoals.filter(g => g.status === "draft" && g.approval === "approved").length], ["History records", w?.historyAvailable ? history.length : null]] as const;
  function select(s: Submission) { setSelected({ submission: s, source: w }); }
  return <main className={styles.approvals} aria-labelledby={`${id}-title`}>
    <p className={styles.muted}>Goal &amp; OKR / Approvals</p><header className={styles.head}><div><h1 id={`${id}-title`}>Goal Approvals</h1><p>Review exact submissions and manage your own Goal approvals.</p></div>{onMyGoals && <button type="button" disabled={c.busy} onClick={onMyGoals}>My Goals</button>}</header>
    <div className={styles.stats} aria-label="Approval summary">{counts.map(([title, count]) => <section key={title} className={styles.panel}><small>{title}</small><strong>{!w ? "…" : count ?? "Unavailable"}</strong></section>)}</div>
    {c.notice && <p className={styles.note} role="status">{c.notice}{c.error ? " The action succeeded, but refresh failed. Retry loading; do not repeat the write." : ""}</p>}
    {c.actionError && <p className={styles.error} role="alert">{c.actionError}</p>}
    {(c.uncertain || c.actionError) && <button type="button" disabled={c.busy} onClick={c.retry}>Reload workspace before retrying</button>}
    {c.loading ? <section className={styles.panel} aria-busy="true"><p role="status">Loading authorized approval workspace…</p></section> : c.error ? <section className={styles.panel}><p role="alert" className={styles.error}>{c.error}</p><button type="button" onClick={c.retry}>Retry loading approvals</button></section> : w && <>
      {!w.historyAvailable && <p className={styles.note}>Some legacy submission history is unavailable. No snapshots or historical decisions have been invented.</p>}
      <section className={styles.panel} aria-label="Approval workspace filters">
        <div className={styles.actions} role="group" aria-label="Approval workspace">{(["inbox", "mine", "history"] as const).map(value => <button type="button" key={value} aria-pressed={tab === value} className={tab === value ? styles.primary : ""} disabled={c.busy} onClick={() => { setTab(value); setSelected(null); }}>{value === "inbox" ? "Pending decisions" : value === "mine" ? "My submissions" : "History"}</button>)}</div>
        <div className={styles.filters}><label htmlFor={`${id}-search`}>Search<input id={`${id}-search`} name="approvalSearch" type="search" maxLength={160} value={search} onChange={e => { setSearch(e.target.value); setSelected(null); }} placeholder="Search Goal title" /></label>
          <label htmlFor={`${id}-plan`}>Goal Plan<select id={`${id}-plan`} name="approvalPlan" value={planId} onChange={e => { setPlanId(e.target.value); setSelected(null); }}><option value="">All Plans</option>{[...plans].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([value, label]) => <option key={value} value={value}>{label}{[...plans.values()].filter(t => t === label).length > 1 ? ` (${value})` : ""}</option>)}</select></label>
          <button type="button" onClick={() => { setSearch(""); setPlanId(""); setSelected(null); }}>Clear filters</button></div>
      </section>
      {tab === "mine" ? <section aria-label="My Goal submissions">{w.myGoals.filter(g => match(g.title, g.planId)).map(g => <article key={g.id} className={styles.panel}>
        <div className={styles.head}><div><small>{human(g.scope)} · {g.planTitle}</small><h2>{g.title}</h2><p>Version {g.version ?? "Unavailable"} · {human(g.status)} · {human(g.approval)} · Approval revision {g.approvalRevision ?? "Unavailable"}</p></div></div>
        <GoalApprovalActions row={g} controller={c} />
        <div className={styles.actions}>{g.canViewDetails && onViewGoal && <button type="button" disabled={c.busy} onClick={() => onViewGoal(g.id)}>View Goal</button>}{w.submissions.filter(s => s.goalId === g.id && s.status === "pending").map(s => <button type="button" key={s.id} disabled={c.busy} onClick={() => select(s)}>View pending submission</button>)}</div>
      </article>)}{!w.myGoals.some(g => match(g.title, g.planId)) && <p className={styles.panel}>No matching personal Goals.</p>}</section> : <section aria-label={tab === "inbox" ? "Pending approval decisions" : "Authorized submission history"}>
        {rows.map(s => <article key={s.id} className={styles.panel}><div className={styles.head}><div><small>{human(s.snapshot.scope)} · {s.snapshot.planTitle}</small><h2>{s.snapshot.title}</h2><p>{s.snapshot.ownerName} · Version {s.version} · Submitted {s.submittedAt.slice(0, 10)}</p></div><span className={styles.pill}>{human(s.status)}</span></div>
          {s.reason && <p>Decision reason: {s.reason}</p>}<button type="button" disabled={c.busy} onClick={() => select(s)}>{s.canDecide ? "Review submission" : "View snapshot"}</button></article>)}
        {!rows.length && <p className={styles.panel}>{tab === "inbox" ? "No matching pending decisions." : "No matching historical submissions."}</p>}
      </section>}
      {initialSubmissionId && !initial && <p role="status">Requested submission unavailable. It may be missing or inaccessible.</p>}
      {s && <section className={`${styles.panel} ${styles.review}`} aria-label="Submitted version review"><div className={styles.head}><div><small>Immutable submitted version {s.version}</small><h2 tabIndex={-1} ref={review}>{s.snapshot.title}</h2></div><button type="button" disabled={c.busy} onClick={() => setSelected(null)}>Close review</button></div>
        <p>{s.snapshot.description || "No description provided."}</p><p><strong>Owner:</strong> {s.snapshot.ownerName} · {human(s.snapshot.scope)} · {s.snapshot.planTitle}</p>
        <p><strong>Alignment:</strong> {s.snapshot.alignmentLabel}</p><p><strong>Aggregation:</strong> {human(s.snapshot.aggregationMode)}</p><p>Submitted by {s.submittedByName} · Assigned approver {s.approverName}</p><p>Business version {s.version} · Approval revision {s.approvalRevision} · {human(s.status)}</p>
        {s.snapshot.configuration === null ? <p role="status">Submitted contributor configuration is unavailable. Decision access is withheld.</p> : s.snapshot.configuration && <section aria-label="Submitted aggregation configuration"><h3>Submitted contribution rules</h3><p>Own KR share: {s.snapshot.configuration.ownShareBps / 100}% · Child share: {s.snapshot.configuration.childShareBps / 100}%</p>{s.snapshot.configuration.children.map(x => <p key={x.goalId}>{s.snapshot.contributors?.find(c => c.id === x.goalId)?.title ?? "Contributor unavailable"} · {x.goalId} · {x.weightBps / 100}%</p>)}</section>}
        <h3>Submitted Key Results</h3>{!s.snapshot.keyResults.length && <p>No own Key Results. This submitted definition uses Children Only.</p>}{s.snapshot.keyResults.map((k, i) => <div className={styles.kr} key={i}><strong>{k.title}</strong><p>{human(k.type)} · {k.baseline} → {k.target} {k.unit} · Evidence {k.evidenceRequired ? "required" : "optional"}</p></div>)}
        {s.reason && <p>Decision reason: {s.reason}</p>}
        {s.canDecide && <DecisionForm key={`${s.id}:${s.version}:${s.approvalRevision}`} submission={s} employeeId={employeeId} disabled={c.busy || c.blocked} save={async (decision, reason) => { if (await c.mutate(s.goalId, "decide", { expectedVersion: s.version, expectedApprovalRevision: s.approvalRevision, submissionId: s.id, decision, reason, confirmed: true })) setSelected(null); }} />}
        {s.canWithdraw && <button type="button" disabled={c.busy || c.blocked} onClick={async () => { if (window.confirm(`Withdraw submission ${s.id}, business version ${s.version}? Its history will remain.`) && await c.mutate(s.goalId, "withdraw", { expectedVersion: s.version, expectedApprovalRevision: s.approvalRevision, submissionId: s.id })) setSelected(null); }}>Withdraw submission</button>}
      </section>}
    </>}
  </main>;
}
export function DecisionForm({ submission, employeeId, disabled, save }: { submission: Submission; employeeId: string; disabled: boolean; save: (decision: Decision, reason: string) => Promise<void> }) {
  const id = useId(), [decision, setDecision] = useState<Decision>("approve"), [reason, setReason] = useState(""), [confirmed, setConfirmed] = useState(false);
  const error = decisionError(submission, employeeId, decision, reason, confirmed);
  return <form onSubmit={e => { e.preventDefault(); if (!disabled && !error) void save(decision, reason.trim()); }}><fieldset disabled={disabled} className={styles.decision}>
    <legend>Independent decision</legend><label htmlFor={`${id}-decision`}>Decision<select id={`${id}-decision`} name="decision" value={decision} onChange={e => { setDecision(e.target.value as Decision); setConfirmed(false); }}><option value="approve">Approve</option><option value="request_changes">Request changes</option><option value="reject">Reject</option></select></label>
    <label htmlFor={`${id}-reason`}>Reason ({decision === "approve" ? "optional" : "required"})<textarea id={`${id}-reason`} name="reason" maxLength={1000} required={decision !== "approve"} value={reason} onChange={e => { setReason(e.target.value); setConfirmed(false); }} /></label>
    <label className={styles.check} htmlFor={`${id}-confirmed`}><input id={`${id}-confirmed`} name="confirmed" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />I reviewed this exact submitted version {submission.version}.</label>
    <p className={styles.muted}>{error ?? "Ready to record this exact submission decision."}</p><button type="submit" className={styles.primary} disabled={disabled || !!error}>Record decision</button>
  </fieldset></form>;
}
