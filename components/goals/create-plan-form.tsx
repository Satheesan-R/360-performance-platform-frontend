"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CreatePlanError, type CreatePlanAdapter, type FieldErrors, type PlanFormValues } from "./create-plan.types";
import type { PlanDetail } from "./plans.types";
import { initialValues, isDraftReceipt, LIMITS, toInput, validatePlan } from "./create-plan-validation";
import styles from "./create-plan.module.css";

interface Props {
  adapter: CreatePlanAdapter;
  canCreate: boolean;
  prototype?: boolean;
  onCancel: () => void | Promise<void>;
  onCheckPlans?: () => void | Promise<void>;
  onDone: (plan: PlanDetail) => void | Promise<void>;
}

export default function CreateGoalPlanForm({ adapter, canCreate, prototype = false, onCancel, onCheckPlans, onDone }: Props) {
  const id = useId();
  const [values, setValues] = useState<PlanFormValues>({ ...initialValues });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [saved, setSaved] = useState<PlanDetail | null>(null);
  const [leaving, setLeaving] = useState(false);
  const lock = useRef(false);
  const receipt = useRef<PlanDetail | null>(null);
  const uncertain = useRef(false);
  const mounted = useRef(false);
  const allowLeave = useRef(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(initialValues);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!dirty || saved || unknown) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (allowLeave.current || receipt.current || uncertain.current) return;
      event.preventDefault(); event.returnValue = "";
    }
    function beforeLink(event: MouseEvent) {
      if (allowLeave.current || receipt.current || uncertain.current || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.pathname === window.location.pathname && destination.search === window.location.search && destination.origin === window.location.origin) return;
      if (lock.current || !window.confirm("Discard unsaved form changes?")) {
        event.preventDefault(); event.stopImmediatePropagation();
      } else allowLeave.current = true;
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", beforeLink, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", beforeLink, true); };
  }, [dirty, saved, unknown]);

  function update(key: keyof PlanFormValues, value: string) {
    if (lock.current || receipt.current || uncertain.current) return;
    setValues(previous => ({ ...previous, [key]: value }));
    setErrors(previous => ({ ...previous, [key]: undefined }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || receipt.current || uncertain.current || !canCreate) return;
    const validation = validatePlan(values);
    setErrors(validation);
    if (Object.keys(validation).length) {
      setMessage("Correct the highlighted fields.");
      event.currentTarget.querySelector<HTMLElement>(`[name="${Object.keys(validation)[0]}"]`)?.focus();
      return;
    }
    lock.current = true; setBusy(true); setMessage("");
    try {
      const input = toInput(values);
      const plan = await adapter.create(input);
      if (!isDraftReceipt(plan, input)) throw new Error("Unexpected creation receipt");
      receipt.current = plan;
      if (mounted.current) setSaved(plan);
    } catch (error) {
      if (error instanceof CreatePlanError && error.definiteNoWrite) {
        if (mounted.current) setMessage(error.message);
      } else {
        uncertain.current = true;
        if (mounted.current) {
          setUnknown(true);
          setMessage("Creation could not be confirmed. Check the Goal Plans list before attempting another creation.");
        }
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function done() {
    if (!receipt.current || lock.current) return;
    lock.current = true; setLeaving(true); setMessage("");
    try { await onDone(receipt.current); }
    catch {
      if (mounted.current) setMessage("Plan was saved. Refresh or navigation failed; retry opening the list. The Plan will not be created again.");
    } finally {
      lock.current = false;
      if (mounted.current) setLeaving(false);
    }
  }

  async function cancel() {
    if (lock.current) return;
    if (!uncertain.current && dirty && !window.confirm("Discard unsaved form changes?")) return;
    lock.current = true; allowLeave.current = true; setLeaving(true); setMessage("");
    try { await (uncertain.current ? onCheckPlans ?? onCancel : onCancel)(); }
    catch {
      allowLeave.current = false;
      if (mounted.current) setMessage("Unable to open Goal Plans. Please try again.");
    } finally {
      lock.current = false;
      if (mounted.current) setLeaving(false);
    }
  }

  function field(key: Exclude<keyof PlanFormValues, "description">, label: string, type = "text", placeholder = "") {
    return <div className={styles.field}>
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <input id={`${id}-${key}`} name={key} type={type} value={values[key]} placeholder={placeholder} required
        maxLength={key === "title" ? LIMITS.title : undefined}
        min={key === "graceDays" ? 0 : key === "endDate" ? values.startDate || "0001-01-01" : type === "date" ? "0001-01-01" : undefined}
        max={key === "graceDays" ? LIMITS.graceDays : type === "date" ? "9999-12-31" : undefined}
        step={key === "graceDays" ? 1 : undefined} aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `${id}-${key}-error` : key === "graceDays" ? `${id}-grace-hint` : undefined}
        onChange={event => update(key, event.target.value)} />
      {errors[key] && <small className={styles.error} id={`${id}-${key}-error`}>{errors[key]}</small>}
    </div>;
  }

  return <main className={styles.createPlan} aria-labelledby={`${id}-heading`}>
    <p className={styles.crumb}>Goal &amp; OKR / Goal Plans / Create</p>
    <header><h1 id={`${id}-heading`}>Create Goal Plan</h1><p>Define a period for managing organizational goals and measurable outcomes.</p></header>
    {prototype && <p className={styles.note}>Interactive prototype · Browser memory only. Records reset on a full reload and are not saved to the backend.</p>}
    {saved ? <section className={styles.card} aria-label="Draft creation receipt">
      <div className={styles.success} role="status"><h2>Goal Plan created</h2><p>{saved.title} has been saved as a draft{prototype ? " in prototype state" : ""}.</p></div>
      <p className={styles.receiptDetails}>{saved.startDate} – {saved.endDate} · {saved.graceDays} grace days · Independent approval required</p>
      {message && <p role="alert" className={styles.error}>{message}</p>}
      <div className={styles.actions}><button type="button" className={styles.primary} disabled={leaving} onClick={done}>{leaving ? "Opening…" : "Back to Goal Plans"}</button></div>
    </section> : !canCreate ? <section className={styles.card}>
      <p role="alert">You do not have permission to create Goal Plans.</p><div><button type="button" disabled={leaving} onClick={cancel}>Back to Goal Plans</button></div>
    </section> : <form noValidate onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy || unknown || leaving}>
        <legend className={styles.srOnly}>Goal Plan fields</legend>
        <section className={styles.card} aria-labelledby={`${id}-information`}>
          <h2 id={`${id}-information`}>Plan information</h2>
          {field("title", "Plan name *", "text", "e.g. Banking Application Delivery")}
          <div className={styles.field}>
            <label htmlFor={`${id}-description`}>Description (optional)</label>
            <textarea id={`${id}-description`} name="description" value={values.description} rows={4} maxLength={LIMITS.description}
              aria-invalid={!!errors.description} aria-describedby={`${id}-description-count${errors.description ? ` ${id}-description-error` : ""}`}
              onChange={event => update("description", event.target.value)} placeholder="Describe the purpose and expected outcomes…" />
            {errors.description && <small id={`${id}-description-error`} className={styles.error}>{errors.description}</small>}
            <small id={`${id}-description-count`}>{values.description.length}/{LIMITS.description} characters</small>
          </div>
          <div className={styles.dateGrid}>{field("startDate", "Start date *", "date")}{field("endDate", "End date *", "date")}</div>
          <small>Overlapping Goal Plan periods are allowed.</small>
        </section>
        <section className={styles.card} aria-labelledby={`${id}-policies`}>
          <h2 id={`${id}-policies`}>Plan policies</h2>
          <div className={styles.policy}><div><strong>Independent Goal approval</strong><p>Exemptions require separately authorized policy.</p></div><span>Required</span></div>
          {field("graceDays", "Grace period (days) *", "number")}
          <small id={`${id}-grace-hint`}>Additional check-in days after the end date, only while the Plan remains active and policy allows it. Enter 0–365 days.</small>
          <div className={styles.policy}><div><strong>Progress tracking</strong><p>Manual check-ins with automatic calculation</p></div></div>
        </section>
        <div className={styles.note}><strong>New Plans start in Draft</strong><p>Prepare Goals and Key Results before authorized activation. No Review Cycle is created automatically.</p></div>
      </fieldset>
      {message && <p role="alert" className={styles.error}>{message}</p>}
      <footer className={styles.actions}>
        <button type="button" disabled={busy || leaving} onClick={cancel}>{leaving ? "Opening…" : unknown ? "Check Goal Plans" : "Cancel"}</button>
        <button type="submit" className={styles.primary} disabled={busy || unknown || leaving}>{busy ? "Saving…" : "Create Goal Plan"}</button>
      </footer>
    </form>}
  </main>;
}
