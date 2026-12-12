"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Decision, VerificationAdapter, VerificationRequest, VerificationResult } from "./verification.types";
import { decisionError, makeInput, measurementPreview, safeEvidenceLink, validResult } from "./verification-validation";
import { formatProgress } from "./overview-utils";
import styles from "./verification.module.css";
interface Props { record: VerificationRequest; employeeId: string; adapter: VerificationAdapter; stale: boolean; isCurrent: () => boolean; onClose: (reconcile?: boolean) => void; onSaved: (r: VerificationResult) => Promise<void>; onBusy: (busy: boolean) => void }
export default function VerificationReviewForm({ record: r, employeeId, adapter, stale, isCurrent, onClose, onSaved, onBusy }: Props) {
  const id = useId(), [decision, setDecision] = useState<Decision>("accepted"), [reason, setReason] = useState(""), [confirmed, setConfirmed] = useState(false), [error, setError] = useState("");
  const [busy, setBusy] = useState(false), [blocked, setBlocked] = useState(false), [receipt, setReceipt] = useState<VerificationResult | null>(null);
  const lock = useRef(false), outcome = useRef(false), alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!reason && !confirmed && !busy) return;
    const unload = (e: BeforeUnloadEvent) => { if (!outcome.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", unload); return () => window.removeEventListener("beforeunload", unload);
  }, [reason, confirmed, busy]);
  function close() { if (!lock.current && (!reason && !confirmed || outcome.current || window.confirm("Discard this unsaved verification review?"))) onClose(blocked || stale); }
  async function refreshSaved(saved: VerificationResult) {
    if (lock.current || !isCurrent()) return;
    lock.current = true; setBusy(true); onBusy(true);
    try { await onSaved(saved); }
    catch { if (alive.current && isCurrent()) setError("Decision saved. Refresh failed; retry the refresh only. The decision will not be submitted again."); }
    finally { lock.current = false; if (alive.current && isCurrent()) { setBusy(false); onBusy(false); } }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current || outcome.current || blocked || stale || !isCurrent()) return;
    const message = decisionError(r, employeeId, decision, reason, confirmed);
    if (message) { setError(message); return; }
    const input = makeInput(r, decision, reason);
    lock.current = true; setBusy(true); onBusy(true); setError("");
    let saved: VerificationResult | undefined;
    try {
      const result = await adapter.decide(r.goalId, r.krId, r.id, input);
      if (!validResult(result, r, input)) throw Error("Unconfirmed receipt");
      outcome.current = true; saved = result;
    } catch (cause) {
      if (!alive.current || !isCurrent()) return;
      const known = (cause as { confirmedRejected?: boolean })?.confirmedRejected === true, code = (cause as { code?: string })?.code;
      setConfirmed(false);
      if (!known || ["STALE_REVISION", "LOCKED", "UNAVAILABLE", "UNAUTHENTICATED"].includes(code ?? "")) setBlocked(true);
      setError(known ? "Decision was rejected. Your reason is preserved. Reload and review the exact submission again before confirming." : "Decision outcome is uncertain. Reconcile history before another attempt. This write will not be retried automatically.");
    } finally { lock.current = false; if (alive.current && isCurrent()) { setBusy(false); onBusy(false); } }
    if (saved && alive.current && isCurrent()) { setReceipt(saved); await refreshSaved(saved); }
  }
  const definition = r.definition, frozen = busy || blocked || stale;
  return <section className={`${styles.card} ${styles.review}`} aria-label="Exact submitted measurement" aria-busy={busy}>
    <div className={styles.between}><div><small>EXACT SUBMITTED MEASUREMENT</small><h2>Review submission #{r.sequence}</h2><p>Submission: {r.id} · Goal version {r.goalVersion ?? "Unavailable"} · {r.submittedAt}</p></div><button type="button" disabled={busy} onClick={close}>Close review</button></div>
    <h3>{r.goalTitle}</h3><p>{r.krTitle} · {r.planTitle} · {r.scope}</p>
    <div className={styles.grid}><p>Accountable owner: <strong>{r.ownerName}</strong></p><p>Submitted by: <strong>{r.actorName}</strong></p></div>
    {r.correctsId && <p className={styles.note}>Correction of record {r.correctsId}. The earlier measurement and decision are preserved.</p>}
    {definition ? <><p>Measurement: {definition.type} · Evidence {definition.evidenceRequired ? "required" : "optional"}</p><div className={styles.stats}>{[["Baseline", definition.baseline], ["Target", definition.target], ["Submitted actual", r.actual]].map(([name, value]) => <article className={styles.card} key={name}><small>{name}</small><strong>{value} {definition.unit}</strong></article>)}</div><p className={styles.note}>Measurement progress: {formatProgress(measurementPreview(r))}. This is not a post-decision projection.</p></> : <p role="status">Submitted measurement definition unavailable. Current editable fields have not been substituted.</p>}
    <h3>Submitted comment</h3><p className={styles.raw}>{r.comment || "No comment provided."}</p><h3>Evidence links</h3>
    {!r.evidenceLinks.length && <p>No evidence links submitted.</p>}{r.evidenceLinks.map((link, i) => <p key={i} className={styles.raw}>{safeEvidenceLink(link) ? <a href={link} target="_blank" rel="noopener noreferrer">{link}</a> : <span>Unsafe historical link — not clickable: {link}</span>}</p>)}
    <small>Open evidence independently. A link alone does not establish achievement.</small>
    {receipt ? <><p role="status" className={styles.success}>Decision saved as {receipt.decision}.</p>{error && <p role="alert">{error}</p>}<button type="button" disabled={busy} onClick={() => void refreshSaved(receipt)}>Refresh saved decision</button></> : r.status === "pending" && r.canVerify ? <form onSubmit={submit} noValidate>
      <h3>Independent decision</h3>{stale && <p role="alert" className={styles.error}>The submission or permissions changed. Reload and review again; fresh confirmation is required.</p>}{error && <p role="alert" className={styles.error}>{error}</p>}
      <fieldset disabled={frozen} className={styles.fields}><label htmlFor={`${id}-decision`}>Decision<select id={`${id}-decision`} name="decision" value={decision} onChange={e => { if (!lock.current) { setDecision(e.target.value as Decision); setConfirmed(false); setError(""); } }}><option value="accepted">Accept achievement</option><option value="rejected">Reject achievement</option></select></label>
        <label htmlFor={`${id}-reason`}>{decision === "rejected" ? "Rejection reason (required)" : "Reason (optional)"}<textarea id={`${id}-reason`} name="reason" rows={3} maxLength={1000} value={reason} onChange={e => { if (!lock.current) { setReason(e.target.value); setConfirmed(false); setError(""); } }} /></label>
        <label className={styles.confirm} htmlFor={`${id}-confirm`}><input id={`${id}-confirm`} name="confirmed" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />I reviewed this exact submission and its supporting evidence.</label>
      </fieldset><div className={styles.between}><button type="button" disabled={busy} onClick={close}>{blocked || stale ? "Reload history" : "Cancel"}</button><button className={styles.primary} type="submit" disabled={frozen}>{busy ? "Saving…" : "Record decision"}</button></div>
    </form> : <p className={styles.note}>{r.status === "pending" ? r.blocker ?? "Decision unavailable." : `${r.status} · ${r.verifierName ?? "Verifier unavailable"} · ${r.decidedAt ?? "Decision date unavailable"} · ${r.decisionReason || "No reason recorded"}`}</p>}
  </section>;
}
