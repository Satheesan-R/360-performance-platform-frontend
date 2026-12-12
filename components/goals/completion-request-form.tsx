"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Adapter, Decision, GoalRow, RequestRow, Result } from "./completion.types";
import { decisionBody, decisionError, requestBody, requestError, validResult } from "./completion-validation";
import styles from "./completion.module.css";
export interface MutationProps { adapter: Adapter; employeeId: string; stale: boolean; isCurrent: () => boolean; onClose: () => void; onSaved: (result: Result) => Promise<void>; onBusy: (busy: boolean) => void }
export default function CompletionRequestForm(props: MutationProps & { goal: GoalRow }) { return <CompletionMutationForm {...props} goal={props.goal} />; }
export function CompletionMutationForm({ adapter, employeeId, stale, isCurrent, onClose, onSaved, onBusy, goal, request }: MutationProps & { goal?: GoalRow; request?: RequestRow }) {
  const id = useId(), [decision, setDecision] = useState<Decision>("confirmed"), [reason, setReason] = useState(""), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [blocked, setBlocked] = useState(false), [error, setError] = useState(""), [receipt, setReceipt] = useState<Result | null>(null);
  const lock = useRef(false), committed = useRef(false), alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!reason && !confirmed && !busy) return;
    const unload = (e: BeforeUnloadEvent) => { if (!committed.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", unload); return () => window.removeEventListener("beforeunload", unload);
  }, [reason, confirmed, busy]);
  function close() { if (!lock.current && (committed.current || !reason && !confirmed || window.confirm("Discard this unsaved completion form?"))) onClose(); }
  async function refreshSaved(saved: Result) {
    if (lock.current || !isCurrent()) return;
    lock.current = true; setBusy(true); onBusy(true);
    try { await onSaved(saved); } catch { if (alive.current && isCurrent()) setError("Saved successfully. Refresh failed; retry the refresh only. This write will not be repeated."); }
    finally { lock.current = false; if (alive.current && isCurrent()) { setBusy(false); onBusy(false); } }
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); if (lock.current || committed.current || blocked || stale || !isCurrent()) return;
    const message = request ? decisionError(request, employeeId, decision, reason, confirmed) : requestError(goal!, employeeId, reason, confirmed);
    if (message) { setError(message); return; }
    const input = request ? decisionBody(request, decision, reason) : requestBody(goal!, reason);
    lock.current = true; setBusy(true); onBusy(true); setError("");
    let saved: Result | undefined;
    try {
      const result = request ? await adapter.decide(request.goalId, request.id, input as ReturnType<typeof decisionBody>) : await adapter.request(goal!.id, input);
      if (!validResult(result, input, request ? decision : undefined, request?.id)) throw Error("Uncertain receipt");
      committed.current = true; saved = result;
      if (alive.current && isCurrent()) setReceipt(result);
    } catch (cause) {
      if (alive.current && isCurrent()) {
        const error = cause as { confirmedRejected?: boolean; code?: string };
        setBlocked(!error.confirmedRejected || error.code !== "INVALID_INPUT");
        setConfirmed(false); setError(error.confirmedRejected ? "Save rejected. Your inputs are preserved. Reload and review current proof before retrying." : "Write outcome is uncertain. Reload and reconcile before any further submission; do not repeat this write.");
      }
    } finally { lock.current = false; if (alive.current && isCurrent()) { setBusy(false); onBusy(false); } }
    if (saved && alive.current && isCurrent()) await refreshSaved(saved);
  }
  const frozen = busy || blocked || stale || !!receipt || !!goal && !goal.canRequest;
  return <section className={styles.form} aria-label={request ? "Independent completion decision" : "Request completion"}>
    <h3>{request ? "Independent decision" : "Request completion"}</h3>
    {stale && !receipt && <p role="alert" className={styles.error}>The Goal, proof or permissions changed. Reload and review again; fresh confirmation is required.</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {receipt ? <><p role="status">Saved successfully: {receipt.requestStatus}. {receipt.goalStatus === "completed" ? "Goal is Completed." : "Goal remains Active."}</p><button type="button" disabled={busy} onClick={() => void refreshSaved(receipt)}>Refresh saved completion</button></> : <form onSubmit={submit} noValidate>
      <fieldset disabled={frozen}>
        {request && <label htmlFor={`${id}-decision`}>Decision<select id={`${id}-decision`} name="decision" value={decision} onChange={e => { setDecision(e.target.value as Decision); setConfirmed(false); setError(""); }}><option value="confirmed" disabled={!request.canConfirm}>Confirm completion</option><option value="rejected">Reject request</option></select></label>}
        <label htmlFor={`${id}-reason`}>{request ? decision === "rejected" ? "Rejection reason (required)" : "Decision reason (optional)" : "Owner note (optional)"}<textarea id={`${id}-reason`} name="reason" maxLength={1000} rows={3} value={reason} onChange={e => { setReason(e.target.value); setConfirmed(false); setError(""); }} /></label>
        <label className={styles.confirm} htmlFor={`${id}-confirmed`}><input id={`${id}-confirmed`} name="confirmed" type="checkbox" checked={confirmed && !stale} onChange={e => setConfirmed(e.target.checked)} />{request ? "I reviewed this exact request and its verified proof." : "I reviewed the verified targets."}</label>
      </fieldset>
      <div className={styles.between}><button type="button" disabled={busy} onClick={close}>{blocked || stale ? "Reload and reconcile" : "Cancel"}</button><button className={styles.primary} type="submit" disabled={frozen || !confirmed}>{busy ? "Saving…" : request ? "Record decision" : "Request completion"}</button></div>
      {!request && <p>The Goal remains Active until independently confirmed.</p>}
    </form>}
  </section>;
}
