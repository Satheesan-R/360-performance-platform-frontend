"use client";
import { verifiedLabel } from "./overview-utils";

import { useState } from "react";
import type { CheckInAdapter, CheckInGoal, CheckInKR, CheckInResult, CheckInSelection } from "./check-ins.types";
import { useCheckIns } from "./use-check-ins";
import { displayProgress } from "./key-result-validation";
import { actualLabel } from "./my-goals-utils";
import CheckInForm from "./check-in-form";
import CheckInActions from "./check-in-actions";
import styles from "./check-ins.module.css";
interface Props { adapter: CheckInAdapter; identityKey: string; employeeId: string; selection?: CheckInSelection; refreshKey?: number; isCurrent?: () => boolean; onViewGoal?: (id: string) => void; onMyGoals?: () => void; onCommitted?: () => void | Promise<void> }
const alwaysCurrent = () => true;
export default function ManualCheckIns(props: Props) { return <CheckInWorkspace key={JSON.stringify([props.identityKey, props.employeeId, props.selection])} {...props} />; }
export function CheckInWorkspace({ adapter, employeeId, selection = {}, refreshKey, isCurrent = alwaysCurrent, onViewGoal, onMyGoals, onCommitted }: Props) {
  const c = useCheckIns(adapter, employeeId, refreshKey, isCurrent), w = c.data;
  const [search, setSearch] = useState(""), [plan, setPlan] = useState("");
  const [chosen, setChosen] = useState<{ goal: CheckInGoal; kr: CheckInKR; correctsId?: string } | null | undefined>(undefined);
  const [receipt, setReceipt] = useState<CheckInResult | null>(null), [relatedError, setRelatedError] = useState("");
  const requestedGoal = w?.goals.find(g => g.id === selection.goalId), requestedKR = requestedGoal?.keyResults?.find(k => k.id === selection.krId);
  const initial = requestedGoal && requestedKR?.canCheckIn && (!selection.correctsId || requestedKR.history?.at(-1)?.id === selection.correctsId) ? { goal: requestedGoal, kr: requestedKR, correctsId: selection.correctsId } : null;
  if (chosen === undefined && initial) setChosen(initial);
  // Route preselection is accepted only from the authorized read. Once opened,
  // capture its exact versions, never substitute fresher counters into typed input.
  const active = chosen === undefined ? initial : chosen;
  const latestGoal = active && w?.goals.find(g => g.id === active.goal.id), latestKR = latestGoal?.keyResults?.find(k => k.id === active?.kr.id);
  const stale = !w || !latestGoal || !latestKR?.canCheckIn || latestGoal.version !== active?.goal.version || latestGoal.approvalRevision !== active?.goal.approvalRevision || latestGoal.checkInRevision !== active?.goal.checkInRevision;
  function open(s: CheckInSelection) { const goal = w?.goals.find(g => g.id === s.goalId), kr = goal?.keyResults?.find(k => k.id === s.krId); if (goal && kr?.canCheckIn) { setChosen({ goal, kr, correctsId: s.correctsId }); setReceipt(null); } }
  function saved(result: CheckInResult) {
    if (!isCurrent()) return;
    setReceipt(result); setChosen(null); c.retry();
    Promise.resolve().then(() => { if (isCurrent()) return onCommitted?.(); }).catch(() => { if (isCurrent()) setRelatedError("The check-in was saved. Related views could not refresh; reload them without repeating the write."); });
  }
  if (active) return <CheckInForm key={`${active.goal.id}:${active.kr.id}:${active.correctsId ?? "new"}`} goal={active.goal} kr={active.kr} correctsId={active.correctsId} adapter={adapter} stale={stale} isCurrent={isCurrent} onSaved={saved} onCancel={() => { setChosen(null); c.retry(); }} />;
  const goals = w?.goals.filter(g => (!plan || g.planId === plan) && `${g.title} ${g.ownerName}`.toLowerCase().includes(search.trim().toLowerCase()) && (!selection.goalId || g.id === selection.goalId)) ?? [];
  const plans = new Map(w?.goals.map(g => [g.planId, g.planTitle]));
  const historyAvailable = w?.goals.every(g => g.checkInRevision !== null && g.keyResults !== null && g.keyResults.every(k => k.history !== null));
  const counts = [["Eligible Goals", w?.goals.filter(g => g.keyResults?.some(k => k.canCheckIn)).length], ["Eligible Key Results", w?.goals.reduce((n, g) => n + (g.keyResults?.filter(k => k.canCheckIn).length ?? 0), 0)],
    ["Visible pending check-ins", historyAvailable ? w?.goals.reduce((n, g) => n + (g.keyResults?.reduce((a, k) => a + (k.history?.filter(r => r.status === "pending").length ?? 0), 0) ?? 0), 0) : null]] as const;
  const unavailable = w && ((selection.krId && !selection.goalId) || (selection.correctsId && !selection.krId) || (selection.goalId && !requestedGoal) || (selection.krId && (!requestedKR?.canCheckIn || selection.correctsId && requestedKR.history?.at(-1)?.id !== selection.correctsId)));
  return <main className={styles.checkIns}>
    <p className={styles.muted}>Goal &amp; OKR / Manual Check-ins</p><header className={styles.between}><div><h1>Manual Check-ins</h1><p>Report actual achievements against your approved Key Results.</p></div>{onMyGoals && <button type="button" onClick={onMyGoals}>My Goals</button>}</header>
    {receipt && <p role="status" className={styles.success}>Check-in saved as pending. Reported Goal progress: {displayProgress(receipt.reportedProgress)}. Verified progress remains unchanged.{c.error ? " Refresh failed; retry loading only. Do not repeat the write." : ""}</p>}
    {relatedError && <p role="status" className={styles.note}>{relatedError}</p>}
    <div className={styles.stats} aria-label="Check-in summary">{counts.map(([label, value]) => <section className={styles.card} key={label}><small>{label}</small><strong>{!w ? "…" : value ?? "Unavailable"}</strong></section>)}</div>
    {c.loading ? <section className={styles.card} aria-busy="true"><p role="status">Loading authorized check-ins…</p></section> : c.error ? <section className={styles.card}><p role="alert" className={styles.error}>{c.error}</p><button type="button" onClick={c.retry}>Retry loading check-ins</button></section> : w && <>
      {unavailable && <p role="alert" className={styles.note}>Requested Goal, Key Result or correction is unavailable or locked. No alternative record was selected.</p>}
      <section className={`${styles.card} ${styles.filters}`} aria-label="Check-in filters"><label htmlFor="check-in-search">Search Goals<input id="check-in-search" name="checkInSearch" type="search" maxLength={160} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by Goal title or owner" /></label>
        <label htmlFor="check-in-plan">Goal Plan<select id="check-in-plan" name="checkInPlan" value={plan} onChange={e => setPlan(e.target.value)}><option value="">All Plans</option>{[...plans].map(([id, title]) => <option key={id} value={id}>{title}{[...plans.values()].filter(t => t === title).length > 1 ? ` (${id})` : ""}</option>)}</select></label><button type="button" onClick={() => { setSearch(""); setPlan(""); }}>Clear filters</button></section>
      {!goals.length && <p className={styles.card}>{w.goals.length ? "No matching Goals." : "No authorized Goals available for check-ins."}</p>}
      {goals.map(g => <section className={styles.card} key={g.id} aria-label={`Check-in Goal: ${g.title}`}>
        <div className={styles.between}><div><small>{g.scope} · {g.planTitle}</small><h2>{g.title}</h2><p>{g.ownerName} · {g.status}</p></div>{onViewGoal && <button type="button" disabled={!g.canViewDetails} onClick={() => onViewGoal(g.id)}>View Goal Details</button>}</div>
        <DualProgress reported={g.reportedProgress} verified={g.verifiedProgress} title={g.title} unverified={g.unverified} />
        {g.keyResults === null ? <p>Key Result information unavailable.</p> : !g.keyResults.length ? <p>No Key Results defined.</p> : g.keyResults.map(k => <article className={styles.kr} key={k.id} aria-label={`Check-in Key Result: ${k.title}`}>
          <h3>{k.title}</h3><p>{k.type} · Baseline {k.baseline} · Target {k.target} {k.unit} · Evidence {k.evidenceRequired ? "required" : "optional"}</p>
          <p>Reported actual: {actualLabel(k.reportedActual, k.unit)} · Verified actual: {actualLabel(k.verifiedActual, k.unit)}</p><DualProgress reported={k.reportedProgress} verified={k.verifiedProgress} title={k.title} unverified={k.unverified} />
          <CheckInActions goal={g} krId={k.id} onOpen={open} />
          {k.history === null ? <p>Complete authorized check-in history unavailable.</p> : <details><summary>Check-in history ({k.history.length})</summary>{!k.history.length && <p>No check-ins recorded.</p>}{[...k.history].reverse().map(r => <section className={styles.history} key={r.id}><strong>#{r.sequence} · {r.actual} {k.unit} · {r.status}</strong><p>{r.actorName} · {r.submittedAt}</p><p>{r.comment || "No comment provided."}{r.correctsId ? ` · Corrects record ${r.correctsId}` : ""}</p>{r.evidenceLinks.map(link => <p key={link} className={styles.evidence}>{link}</p>)}</section>)}</details>}
        </article>)}
      </section>)}
    </>}
  </main>;
}
function DualProgress({ reported, verified, title, unverified }: { reported: number | null; verified: number | null; title: string; unverified?: boolean }) {
  return <div className={styles.dual}>{[["Reported", reported], ["Verified", verified]].map(([name, value]) => {
    const label = verifiedLabel(value as number | null, name === "Verified" && unverified, displayProgress(value as number | null));
    return <div key={name} className={name === "Verified" ? styles.verified : styles.reported}><span>{name} <strong>{label}</strong></span>{label !== "Unavailable" && <div className={styles.track} role="progressbar" aria-label={`${name} progress: ${title}`} aria-valuenow={value as number} aria-valuemin={0} aria-valuemax={100} aria-valuetext={label}><div style={{ width: `${value}%` }} /></div>}</div>;
  })}</div>;
}
