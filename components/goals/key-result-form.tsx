"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { DetailAdapter, GoalDetail, KeyResult, KRFields, Measurement } from "./key-results.types";
import { editable, fieldsFor, isWriteReceipt, lockReason, parseDefinition } from "./key-result-validation";
import styles from "./goal-details.module.css";

interface Props {
  goal: GoalDetail; kr?: KeyResult; adapter: DetailAdapter;
  onSaved: (goal: GoalDetail) => void; onCancel: () => void; isCurrent: () => boolean;
}
export default function KeyResultForm({ goal, kr, adapter, onSaved, onCancel, isCurrent }: Props) {
  const id = useId();
  const [fields, setFields] = useState<KRFields>(() => fieldsFor(kr));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<"uncertain" | "stale" | null>(null);
  const lock = useRef(false), mounted = useRef(false), leave = useRef(false), outcome = useRef(false);
  const fallbackDiscard = useRef<() => boolean>(() => true);
  const allowed = editable(goal, kr), milestone = fields.type === "milestone";
  const dirty = JSON.stringify(fields) !== JSON.stringify(fieldsFor(kr));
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
      if (!window.confirm("Discard unsaved Key Result changes?")) return false;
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
  function patch(values: Partial<KRFields>) {
    if (lock.current || outcome.current || blocked) return;
    setFields(old => ({ ...old, ...values })); setError("");
  }
  function changeType(type: Measurement) {
    patch({ type, baseline: type === "decrease" ? "" : "0", target: type === "milestone" ? "1" : "", unit: type === "milestone" ? "completion" : "" });
  }
  function cancel() {
    if (lock.current) return;
    if (blocked !== "uncertain" && dirty && !window.confirm("Discard unsaved Key Result changes?")) return;
    leave.current = true; onCancel();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || outcome.current || blocked || !allowed || !isCurrent() || goal.version === null) return;
    let input;
    try { input = { ...parseDefinition(fields), expectedVersion: goal.version }; }
    catch (cause) { setError((cause as Error).message); event.currentTarget.querySelector<HTMLInputElement>("input")?.focus(); return; }
    lock.current = true; setBusy(true); setError("");
    let next: GoalDetail;
    try {
      next = kr ? await adapter.edit(goal.id, kr.id, input) : await adapter.add(goal.id, input);
      if (!isWriteReceipt(next, goal, input, kr?.id)) throw Error("Unexpected save receipt");
    } catch (cause) {
      if (!mounted.current || !isCurrent()) return;
      const failure = cause as { confirmedNoWrite?: boolean; code?: string; message?: string };
      const confirmed = failure?.confirmedNoWrite === true;
      if (!confirmed) { outcome.current = true; setBlocked("uncertain"); }
      else if (["STALE_VERSION", "MEASUREMENT_LOCKED", "UNAUTHENTICATED", "FORBIDDEN", "GOAL_UNAVAILABLE", "KR_UNAVAILABLE"].includes(failure.code ?? "")) setBlocked("stale");
      setError(confirmed ? failure.message || "Save rejected. Your inputs are preserved." : "Save outcome is uncertain. Reload the Goal to check the result before attempting another write.");
      return;
    } finally { lock.current = false; if (mounted.current && isCurrent()) setBusy(false); }
    if (!mounted.current || !isCurrent()) return;
    outcome.current = true; leave.current = true;
    onSaved(next);
  }
  let preview = "Enter a valid definition to see an example.";
  try { const definition = parseDefinition(fields); preview = definition.type === "milestone" ? "Example: completion 1 gives 100%." : "Example: halfway to target gives 50%."; } catch { /* Incomplete inputs have no preview. */ }
  const frozen = busy || !!blocked || !allowed;
  return <main className={styles.details} aria-labelledby={`${id}-title`}>
    <p className={styles.crumb}>Goal &amp; OKR / Objectives / Goal Details</p>
    <section className={`${styles.card} ${styles.editor}`}>
      <button type="button" className={styles.back} disabled={busy} onClick={cancel}>← Goal Details</button>
      <h1 id={`${id}-title`}>{kr ? "Edit Key Result" : "Add Key Result"}</h1>
      <p>{goal.title} · Define the measurement, not a check-in.</p>
      {!allowed && <p role="alert" className={styles.error}>{lockReason(goal, kr)}</p>}
      <form noValidate onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={frozen}>
          <legend className={styles.srOnly}>Key Result definition</legend>
          <label htmlFor={`${id}-kr-title`}>Key Result title *<input id={`${id}-kr-title`} name="title" maxLength={160} required value={fields.title} onChange={e => patch({ title: e.target.value })} /></label>
          <label htmlFor={`${id}-type`}>Measurement type<select id={`${id}-type`} name="type" value={fields.type} onChange={e => changeType(e.target.value as Measurement)}>
            <option value="increase">Increase — higher is better</option><option value="decrease">Decrease — lower is better</option><option value="milestone">Milestone — binary completion</option>
          </select></label>
          <div className={styles.fields}>
            <label htmlFor={`${id}-baseline`}>Baseline *<input id={`${id}-baseline`} name="baseline" inputMode="decimal" required readOnly={milestone} value={fields.baseline} onChange={e => patch({ baseline: e.target.value })} /></label>
            <label htmlFor={`${id}-target`}>Target *<input id={`${id}-target`} name="target" inputMode="decimal" required readOnly={milestone} value={fields.target} onChange={e => patch({ target: e.target.value })} /></label>
          </div>
          <label htmlFor={`${id}-unit`}>Unit *<input id={`${id}-unit`} name="unit" maxLength={40} required readOnly={milestone} value={fields.unit} onChange={e => patch({ unit: e.target.value })} /></label>
          <label className={styles.check} htmlFor={`${id}-evidence`}><input id={`${id}-evidence`} name="evidenceRequired" type="checkbox" checked={fields.evidenceRequired} onChange={e => patch({ evidenceRequired: e.target.checked })} />Require evidence for future check-ins</label>
          <p className={styles.note}>{preview} This example is not a recorded achievement.</p>
        </fieldset>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}><button type="button" disabled={busy} onClick={cancel}>{blocked ? "Reload Goal" : "Cancel"}</button><button type="submit" className={styles.primary} disabled={frozen}>{busy ? "Saving…" : "Save Key Result"}</button></div>
      </form>
    </section>
  </main>;
}
