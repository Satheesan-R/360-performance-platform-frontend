"use client";
import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import type { VerificationAdapter, VerificationRequest, VerificationResult } from "./verification.types";
import { counts } from "./verification-validation";
import { useVerification } from "./use-verification";
import VerificationReviewForm from "./verification-review-form";
import { formatProgress, verifiedLabel } from "./overview-utils";
import styles from "./verification.module.css";
interface Props { adapter: VerificationAdapter; identityKey: string; employeeId: string; refreshKey?: number; isCurrent?: () => boolean; onCommitted?: () => void | Promise<void> }
const current = () => true;
export default function AchievementVerification(props: Props) { return <VerificationWorkspace key={JSON.stringify([props.identityKey, props.employeeId])} {...props} />; }
export function VerificationWorkspace({ adapter, employeeId, refreshKey = 0, isCurrent = current, onCommitted }: Props) {
  const c = useVerification(adapter, employeeId, refreshKey, isCurrent), w = c.data;
  const [tab, setTab] = useState<"pending" | "history">("pending"), [search, setSearch] = useState(""), [plan, setPlan] = useState("");
  const [choice, setChoice] = useState<{ record: VerificationRequest; adapter: VerificationAdapter } | null>(null), [workingSource, setWorkingSource] = useState<VerificationAdapter | null>(null), [savedState, setSavedState] = useState<{ adapter: VerificationAdapter; receipt: VerificationResult } | null>(null);
  const source = useRef(adapter);
  useLayoutEffect(() => { source.current = adapter; }, [adapter]);
  const busy = workingSource === adapter, receipt = savedState?.adapter === adapter ? savedState.receipt : null;
  const setBusy = (value: boolean) => setWorkingSource(value ? adapter : null);
  const setReceipt = (value: VerificationResult | null) => setSavedState(value ? { adapter, receipt: value } : null);
  const selected = choice?.adapter === adapter ? choice.record : null;
  const setSelected = (record: VerificationRequest | null) => setChoice(record ? { record, adapter } : null);
  const latest = selected && w?.requests.find(r => r.id === selected.id);
  const stale = !latest || JSON.stringify(latest) !== JSON.stringify(selected);
  const rows = w?.requests ?? [], summary = counts(rows), plans = new Map(rows.map(r => [r.planId, r.planTitle]));
  const filtered = rows.filter(r => (tab === "pending" ? r.status === "pending" : r.status !== "pending") && (!plan || r.planId === plan) && `${r.goalTitle} ${r.krTitle} ${r.ownerName}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.sequence - a.sequence || a.id.localeCompare(b.id));
  async function saved(result: VerificationResult) {
    if (!isCurrent() || source.current !== adapter) return;
    setReceipt(result);
    await c.refresh();
    if (!isCurrent() || source.current !== adapter) return;
    await onCommitted?.();
    if (isCurrent() && source.current === adapter) { setBusy(false); setSelected(null); setTab("history"); }
  }
  function close(reconcile = false) { setSelected(null); setBusy(false); if (reconcile) setTab("history"); c.retry(); }
  return <main className={styles.workspace}>
    <p className={styles.muted}>Goal &amp; OKR / Verification</p><header className={styles.between}><div><h1>Achievement Verification</h1><p>Review independently submitted measurements and evidence.</p></div><Link href="/employee/goals">My Goals</Link></header>
    {receipt && <p role="status" className={styles.success}>Decision saved: {receipt.decision}. Goal reported {formatProgress(receipt.reportedProgress)}, verified {formatProgress(receipt.verifiedProgress)}. Refresh failures do not repeat this decision.</p>}
    <div className={styles.stats} aria-label="Verification summary">{Object.entries(summary).map(([key, value]) => <section className={styles.card} key={key}><small>{key === "pending" ? "Pending decisions" : key === "accepted" ? "Accepted achievements" : "Rejected achievements"}</small><strong>{c.loading ? "…" : !w?.available ? "Unavailable" : value}</strong></section>)}</div>
    {c.loading ? <p role="status" className={styles.card}>Loading authorized verification records…</p> : c.error ? <section className={styles.card}><p role="alert">{c.error}</p><button type="button" disabled={busy} onClick={c.retry}>Retry loading verification</button></section> : w && <>
      <section className={styles.card} aria-label="Verification filters"><div className={styles.tabs}><button type="button" disabled={busy} aria-pressed={tab === "pending"} onClick={() => { setTab("pending"); setSelected(null); }}>Pending decisions</button><button type="button" disabled={busy} aria-pressed={tab === "history"} onClick={() => { setTab("history"); setSelected(null); }}>History</button></div>
        <div className={styles.grid}><label htmlFor="verification-search">Search Goal, KR or owner<input id="verification-search" name="verificationSearch" type="search" maxLength={160} disabled={busy} placeholder="Search submissions…" value={search} onChange={e => { setSearch(e.target.value); setSelected(null); }} /></label><label htmlFor="verification-plan">Goal Plan<select id="verification-plan" name="verificationPlan" disabled={busy} value={plan} onChange={e => { setPlan(e.target.value); setSelected(null); }}><option value="">All Plans</option>{[...plans].map(([id, name]) => <option key={id} value={id}>{name}{[...plans.values()].filter(t => t === name).length > 1 ? ` (${id})` : ""}</option>)}</select></label></div>
      </section>
      {!w.available ? <p role="status" className={styles.card}>Verification is unavailable for your account. No decisions can be made.</p> : !filtered.length && <p className={styles.card}>{rows.length ? "No matching submissions." : "No authorized verification submissions."}</p>}
      {filtered.map(r => <article className={styles.card} key={r.id} aria-label={`Verification submission ${r.id}`}><div className={styles.between}><div><small>{r.scope} · {r.planTitle}</small><h2>{r.goalTitle}</h2><p>{r.krTitle} · {r.ownerName}</p></div><span className={`${styles.pill} ${r.status === "pending" ? styles.pending : ""}`}>{r.status}</span></div>
        <div className={styles.measurement}><div><small>Submitted actual · #{r.sequence}</small><strong>{r.actual} {r.definition?.unit ?? "(unit unavailable)"}</strong><p>{r.submittedAt} · Goal version {r.goalVersion ?? "Unavailable"}</p></div><Progress name="Reported" value={r.reportedProgress} /><Progress name="Verified" value={r.verifiedProgress} unverified={r.unverified} /></div>
        <button type="button" disabled={busy} className={styles.primary} onClick={() => { setSelected(structuredClone(r)); setReceipt(null); }}>{r.status === "pending" ? "Review submission" : "View decision"}</button></article>)}
    </>}
    {selected && <VerificationReviewForm key={`${selected.id}:${selected.checkInRevision}`} record={selected} employeeId={employeeId} adapter={adapter} stale={stale} isCurrent={isCurrent} onClose={close} onSaved={saved} onBusy={setBusy} />}
  </main>;
}
function Progress({ name, value, unverified }: { name: "Reported" | "Verified"; value: number | null; unverified?: boolean }) {
  const label = verifiedLabel(value, name === "Verified" && unverified, formatProgress(value));
  return <div className={name === "Verified" ? styles.verified : styles.reported}><small>Goal {name.toLowerCase()} progress</small><strong>{label}</strong>{label !== "Unavailable" && <div className={styles.track} role="progressbar" aria-label={`Goal ${name.toLowerCase()} progress`} aria-valuenow={value!} aria-valuemin={0} aria-valuemax={100} aria-valuetext={label}><i style={{ width: `${value}%` }} /></div>}</div>;
}
