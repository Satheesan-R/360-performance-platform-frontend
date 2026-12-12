"use client";
import { verifiedLabel } from "./overview-utils";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { CheckInAdapter, CheckInGoal, CheckInKR, CheckInResult } from "./check-ins.types";
import { parseActual, progress, validateForm, validResult } from "./check-in-validation";
import { displayProgress } from "./key-result-validation";
import styles from "./check-ins.module.css";

interface Props { goal: CheckInGoal; kr: CheckInKR; correctsId?: string; adapter: CheckInAdapter; stale: boolean; isCurrent: () => boolean; onSaved: (result: CheckInResult) => void | Promise<void>; onCancel: () => void }
export default function CheckInForm({ goal, kr, correctsId, adapter, stale, isCurrent, onSaved, onCancel }: Props) {
  const id = useId(), last = kr.history?.at(-1);
  const initial = { actual: String(correctsId ? last?.actual ?? "" : kr.reportedActual ?? ""), comment: "", links: "" };
  const [fields, setFields] = useState(initial), [error, setError] = useState("");
  const [busy, setBusy] = useState(false), [blocked, setBlocked] = useState<"uncertain" | "stale" | null>(null);
  const [savedReceipt, setSavedReceipt] = useState<CheckInResult | null>(null);
  const lock = useRef(false), mounted = useRef(false), leave = useRef(false), outcome = useRef(false);
  const fallbackDiscard = useRef<() => boolean>(() => true);
  const dirty = JSON.stringify(fields) !== JSON.stringify(initial);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if ((window as Window & { navigation?: EventTarget }).navigation) return;
    // Older browsers first traverse to an identical entry, keeping this form
    // mounted while Next restores its route. Only confirmed discard goes further.
    const url = window.location.href, state = window.history.state;
    let sentinel = false, disposed = false;
    function back(event: PopStateEvent) {
      if (window.location.href !== url) return;
      event.stopImmediatePropagation(); sentinel = false;
      if (fallbackDiscard.current()) window.history.back();
      else { window.history.pushState(state, "", url); sentinel = true; }
    }
    // React Strict Mode probes effect cleanup before this microtask runs.
    Promise.resolve().then(() => {
      if (disposed) return;
      window.history.pushState(state, "", url); sentinel = true;
      window.addEventListener("popstate", back, true);
    });
    return () => {
      disposed = true;
      window.removeEventListener("popstate", back, true);
      if (sentinel && window.location.href === url) window.history.back();
    };
  }, []);
  useEffect(() => {
    if (!dirty && !busy) return;
    const currentURL = window.location.href;
    function discard() {
      if (leave.current || outcome.current) return true;
      if (lock.current) return false;
      if (!window.confirm("Discard unsaved check-in changes?")) return false;
      leave.current = true; return true;
    }
    function unload(event: BeforeUnloadEvent) {
      if (leave.current || outcome.current) return;
      event.preventDefault(); event.returnValue = "";
    }
    function link(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download") || anchor.href === currentURL) return;
      if (!discard()) { event.preventDefault(); event.stopImmediatePropagation(); }
    }
    fallbackDiscard.current = discard;
    // The Navigation API runs before Next restores a cached route and cleans up
    // this form's effects. popstate alone can run after that restoration.
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    function traverse(event: Event) {
      if ((event as Event & { navigationType?: string }).navigationType === "traverse" && event.cancelable && !discard()) event.preventDefault();
    }
    navigation?.addEventListener("navigate", traverse);
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", link, true);
    return () => {
      window.removeEventListener("beforeunload", unload); fallbackDiscard.current = () => true;
      navigation?.removeEventListener("navigate", traverse);
      document.removeEventListener("click", link, true);
    };
  }, [dirty, busy]);
  function change(patch: Partial<typeof fields>) { if (!lock.current && !blocked && !outcome.current) { setFields(old => ({ ...old, ...patch })); setError(""); } }
  function cancel() { if (lock.current) return; if (!blocked && dirty && !window.confirm("Discard unsaved check-in changes?")) return; leave.current = true; onCancel(); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || blocked || outcome.current || stale || !kr.canCheckIn || !isCurrent()) return;
    const parsed = validateForm(fields.actual, fields.comment, fields.links.split("\n"), kr, !!correctsId);
    if (parsed.error || parsed.actual === null) { setError(parsed.error ?? "Invalid actual."); return; }
    if (goal.version === null || goal.approvalRevision === null || goal.checkInRevision === null || (correctsId && last?.id !== correctsId)) { setError("This Goal or correction context is unavailable. Reload first."); return; }
    const input = { actual: parsed.actual, comment: parsed.comment, evidenceLinks: parsed.evidenceLinks, ...(correctsId ? { correctsId } : {}), expectedVersion: goal.version, expectedApprovalRevision: goal.approvalRevision, expectedCheckInRevision: goal.checkInRevision };
    lock.current = true; setBusy(true); setError("");
    let receipt: CheckInResult | undefined;
    try {
      const result = await adapter.submit(goal.id, kr.id, input);
      if (!validResult(result, goal, kr, input)) throw Error("Unconfirmed write receipt");
      outcome.current = true; receipt = result;
    } catch (cause) {
      if (!mounted.current || !isCurrent()) return;
      const confirmed = (cause as { confirmedRejected?: boolean })?.confirmedRejected === true;
      const code = (cause as { code?: string })?.code;
      if (!confirmed) setBlocked("uncertain");
      else if (["STALE_REVISION", "STALE_CORRECTION", "LOCKED", "UNAVAILABLE"].includes(code ?? "")) setBlocked("stale");
      setError(confirmed ? "Submission was rejected. Your inputs are preserved. Review the fields or reload the current Goal." : "Submission outcome is uncertain. Check history before another attempt; this write will not be retried automatically.");
    } finally { lock.current = false; if (mounted.current && isCurrent()) setBusy(false); }
    if (receipt && mounted.current && isCurrent()) { setSavedReceipt(receipt); await refreshSaved(receipt); }
  }
  async function refreshSaved(receipt: CheckInResult) {
    if (lock.current || !isCurrent()) return;
    leave.current = true; lock.current = true; setBusy(true);
    try { await onSaved(receipt); }
    catch { if (mounted.current && isCurrent()) setError("Check-in saved. Refresh failed; retry the refresh only. This check-in will not be submitted again."); }
    finally { lock.current = false; if (mounted.current && isCurrent()) setBusy(false); }
  }
  const previewActual = parseActual(fields.actual, kr), frozen = busy || !!blocked || stale || !kr.canCheckIn;
  if (savedReceipt) return <main className={styles.checkIns}><h1>Check-in saved</h1><p role="status">Saved as pending. Verified progress remains unchanged.</p>{error && <p role="alert">{error}</p>}<button type="button" disabled={busy} onClick={() => void refreshSaved(savedReceipt)}>Refresh saved check-in</button></main>;
  return <main className={styles.checkIns}>
    <p className={styles.muted}>Goal &amp; OKR / Manual Check-ins / {correctsId ? "Correction" : "New check-in"}</p><h1>{correctsId ? "Correct latest check-in" : "Submit check-in"}</h1><p>Record an absolute actual achievement. Earlier records and decisions remain in history.</p>
    <form className={styles.card} onSubmit={submit} aria-busy={busy} noValidate>
      <h2>{kr.title}</h2><p>{goal.title} · {goal.ownerName}</p><p>{goal.planTitle} · {goal.scope} · {goal.status} · Business version {goal.version ?? "Unavailable"}</p>
      <p>Measurement: {kr.type} · Baseline {kr.baseline} · Target {kr.target} {kr.unit} · Evidence {kr.evidenceRequired ? "required" : "optional"}</p>
      {correctsId && last && <section className={styles.note} aria-label="Referenced previous check-in"><strong>Correcting record #{last.sequence}: {last.actual} {kr.unit} ({last.status})</strong><p>{last.comment || "No comment provided."}</p><small>Reference: {last.id}. The original record and decision will be preserved.</small></section>}
      {stale && <p role="alert" className={styles.error}>The Goal, permissions or history changed while this form was open. Inputs are preserved; reload before submitting.</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <fieldset disabled={frozen} className={styles.fields}>
        <label htmlFor={`${id}-actual`}>Actual achievement *{kr.type === "milestone" ? <select id={`${id}-actual`} name="actual" value={fields.actual} onChange={e => change({ actual: e.target.value })}><option value="">Select completion</option><option value="0">Incomplete (0)</option><option value="1">Complete (1)</option></select> : <input id={`${id}-actual`} name="actual" inputMode="decimal" value={fields.actual} onChange={e => change({ actual: e.target.value })} />}</label>
        <small>Absolute total, not an incremental amount or percentage.</small>
        <label htmlFor={`${id}-comment`}>Comment {correctsId ? "(required correction reason) *" : "(optional)"}<textarea id={`${id}-comment`} name="comment" maxLength={2000} rows={3} value={fields.comment} onChange={e => change({ comment: e.target.value })} /></label>
        <label htmlFor={`${id}-links`}>Evidence links ({kr.evidenceRequired ? "required" : "optional"})<textarea id={`${id}-links`} name="evidenceLinks" rows={2} value={fields.links} onChange={e => change({ links: e.target.value })} placeholder="One HTTPS link per line" /></label>
        <small>Up to five HTTPS links. Avoid credentials or confidential tokens. Links are not fetched or verified here.</small>
      </fieldset>
      <p className={styles.note}>Reported KR preview: {displayProgress(previewActual === null ? null : progress(previewActual, kr))} · Verified: {verifiedLabel(kr.verifiedProgress, kr.unverified, displayProgress(kr.verifiedProgress))} (unchanged)</p>
      <div className={styles.between}><button type="button" disabled={busy} onClick={cancel}>{blocked ? "Check history" : stale ? "Reload Goal" : "Cancel"}</button><button type="submit" className={styles.primary} disabled={frozen}>{busy ? "Saving…" : "Submit for verification"}</button></div>
    </form>
  </main>;
}
