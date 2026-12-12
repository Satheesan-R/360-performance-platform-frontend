"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Adapter, Choice, CreatedObjective, FormFields, Mode, Options } from "./create-objective.types";
import { initialFields, isDraftReceipt, toInput, validate } from "./create-objective-validation";
import styles from "./create-objective.module.css";

interface Props {
  adapter: Adapter; mode?: Mode; initialPlanId?: string; refreshKey?: number; prototype?: boolean;
  onDone: (row: CreatedObjective) => void | Promise<void>;
  onDoneLabel?: string; onViewCreated?: (row: CreatedObjective) => void | Promise<void>;
  onCancel: () => void | Promise<void>; onCheckObjectives?: () => void | Promise<void>;
}
interface Result { key: string; adapter: Adapter; data?: Options; error?: boolean }

// Hosts MUST remount this form on authenticated identity or mode change.
export default function CreateObjectiveForm({ adapter, mode = "assign", initialPlanId = "", refreshKey = 0, prototype = false, onDone, onDoneLabel = "View Goal Details", onViewCreated, onCancel, onCheckObjectives }: Props) {
  const id = useId();
  const [fields, setFields] = useState(() => initialFields(mode, initialPlanId));
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [saved, setSaved] = useState<CreatedObjective | null>(null);
  const [leaving, setLeaving] = useState(false);
  const lock = useRef(false);
  const receipt = useRef<CreatedObjective | null>(null);
  const unknown = useRef(false);
  const mounted = useRef(false);
  const allowLeave = useRef(false);
  const { planId, scope, departmentId, teamId, ownerId } = fields;
  const key = JSON.stringify([mode, planId, scope, departmentId, teamId, ownerId, retry, refreshKey]);
  const current = result?.key === key && result.adapter === adapter ? result : null;
  const options = current?.data;
  const allowed = options ? (mode === "assign" ? options.access.assign : options.access.propose) : false;
  const dirty = JSON.stringify({ ...fields, ownerId: "" }) !== JSON.stringify({ ...initialFields(mode, initialPlanId), ownerId: "" });

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return adapter.options({ mode, planId, scope, departmentId, teamId, ownerId }, controller.signal);
    }).then(data => {
      if (!live || controller.signal.aborted) return;
      // Reject malformed option envelopes through the same recoverable read state.
      if (![data.plans, data.scopes, data.departments, data.teams, data.owners, data.parents].every(Array.isArray) ||
        typeof data.access?.assign !== "boolean" || typeof data.access?.propose !== "boolean") throw new Error("Invalid choices");
      setResult({ key, adapter, data });
      if (mode === "propose" && ownerId !== (data.self?.id ?? "")) {
        setFields(old => ({ ...old, ownerId: data.self?.id ?? "", parentId: "", standaloneReason: "" }));
      }
    }).catch(() => { if (live && !controller.signal.aborted) setResult({ key, adapter, error: true }); });
    return () => { live = false; controller.abort(); };
  }, [adapter, key, mode, planId, scope, departmentId, teamId, ownerId]);

  useEffect(() => {
    if (!dirty || saved || uncertain) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (allowLeave.current || receipt.current || unknown.current) return;
      event.preventDefault(); event.returnValue = "";
    }
    function beforeLink(event: MouseEvent) {
      if (allowLeave.current || receipt.current || unknown.current || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const target = new URL(link.href, window.location.href);
      if (target.href === window.location.href) return;
      if (lock.current || !window.confirm("Discard unsaved Objective changes?")) { event.preventDefault(); event.stopImmediatePropagation(); }
      else allowLeave.current = true;
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", beforeLink, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", beforeLink, true); };
  }, [dirty, saved, uncertain]);

  function change(patch: Partial<FormFields>, upstream = false) {
    if (lock.current || receipt.current || unknown.current) return;
    if (upstream) setResult(null);
    setFields(old => ({ ...old, ...patch, ...(upstream ? { parentId: "", standaloneReason: "" } : {}) }));
    setMessage("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || receipt.current || unknown.current || !options || fields.mode !== mode) return;
    const error = validate(fields, options);
    if (error) { setMessage(error); return; }
    lock.current = true; setBusy(true); setMessage("");
    try {
      const input = toInput(fields, options);
      const row = await adapter.create(input);
      if (!isDraftReceipt(row, input) || (mode === "propose" && row.ownerId !== options.self?.id)) throw new Error("Unexpected creation receipt");
      receipt.current = row;
      if (mounted.current) setSaved(row);
    } catch (error) {
      const definite = typeof error === "object" && error !== null && "definitelyNotWritten" in error && error.definitelyNotWritten === true;
      if (!definite) unknown.current = true;
      if (mounted.current) {
        setUncertain(!definite);
        setMessage(definite ? "Creation was rejected. Your input is preserved. Review the fields and try again." :
          "Creation outcome is uncertain. Check the Objectives list before attempting another creation.");
        // Revalidate choices after a definite rejection; never retry a write.
        if (definite) setRetry(value => value + 1);
      }
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  async function navigate(done: boolean, details = false) {
    if (lock.current) return;
    if (!done && !unknown.current && dirty && !window.confirm("Discard unsaved Objective changes?")) return;
    lock.current = true; allowLeave.current = true; setLeaving(true); setMessage("");
    try {
      if (done && receipt.current) await (details ? onViewCreated ?? onDone : onDone)(receipt.current);
      else await (unknown.current ? onCheckObjectives ?? onCancel : onCancel)();
    } catch {
      allowLeave.current = false;
      if (mounted.current) setMessage(receipt.current ? `Objective was created. Refresh or navigation failed. Retry opening ${details || onDoneLabel === "View Goal Details" ? "Goal Details" : "My Goals"}; it will not be created again.` : "Unable to open Objectives. Please try again.");
    } finally { lock.current = false; if (mounted.current) setLeaving(false); }
  }

  const frozen = busy || uncertain || leaving;
  const validSelection = !!options && validate(fields, options) === null;
  function select(name: "planId" | "scope" | "departmentId" | "teamId" | "ownerId" | "parentId", label: string, items: Choice[], disabled: boolean, onChange: (value: string) => void, placeholder: string, required = true) {
    const value = fields[name];
    const missing = !!value && !items.some(item => item.id === value);
    return <div className={styles.field}>
      <label htmlFor={`${id}-${name}`}>{label}{required ? " *" : ""}</label>
      <select id={`${id}-${name}`} name={name} value={value} required={required} disabled={disabled || frozen}
        aria-invalid={!!options && missing} aria-describedby={options && missing ? `${id}-${name}-unavailable` : undefined}
        onChange={event => onChange(event.target.value)}>
        <option value="">{placeholder}</option>
        {missing && <option value={value} disabled>{options ? "Selected option unavailable" : "Loading selected option…"}</option>}
        {items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      {options && missing && <small className={styles.error} id={`${id}-${name}-unavailable`}>This selection is no longer eligible. Choose an available option.</small>}
      {options && !items.length && !disabled && <small>No eligible options are available.</small>}
    </div>;
  }

  return <main className={styles.formPage} aria-labelledby={`${id}-heading`}>
    <header><p className={styles.crumb}>Goal &amp; OKR / Objectives / Create</p><h1 id={`${id}-heading`}>{mode === "propose" ? "Propose Individual Objective" : "Create Objective"}</h1><p>Define an accountable outcome and its alignment.</p></header>
    {prototype && <p className={styles.note}>Interactive prototype · Browser memory only. Records reset on reload or identity change.</p>}
    {saved ? <section className={styles.card} aria-label="Objective creation receipt">
      <div role="status" className={styles.success}><h2>Objective created</h2><p>{saved.title}</p></div>
      <p>Draft · Not submitted · Own Key Results · Reported 0% · Verified unavailable</p>
      <p>Open Goal Details to add measurable Key Results before submitting for approval.</p>
      {message && <p role="alert" className={styles.error}>{message}</p>}
      <div className={styles.actions}>{onViewCreated && <button type="button" disabled={leaving} onClick={() => navigate(true, true)}>View Goal Details</button>}<button type="button" className={styles.primary} disabled={leaving} onClick={() => navigate(true)}>{leaving ? "Opening…" : onDoneLabel}</button></div>
    </section> : <form noValidate onSubmit={submit} aria-busy={busy}>
      {!current ? <p role="status">Loading eligible choices…</p> : current.error ? <p role="alert" className={styles.error}>Unable to load eligible choices. <button type="button" disabled={frozen} onClick={() => setRetry(value => value + 1)}>Retry choices</button></p> : !allowed ? <p role="alert">Creation is not permitted for this account and mode.</p> : null}
      <fieldset disabled={frozen || (!!options && !allowed)} className={styles.layout}>
        <legend className={styles.srOnly}>Objective fields and initial settings</legend>
        <div className={styles.column}>
          <section className={styles.card} aria-labelledby={`${id}-general`}>
            <h2 id={`${id}-general`}>01 · General information</h2>
            <div className={styles.field}><label htmlFor={`${id}-title`}>Objective title *</label><input id={`${id}-title`} name="title" required maxLength={160} value={fields.title} onChange={event => change({ title: event.target.value })} /></div>
            <div className={styles.field}><label htmlFor={`${id}-description`}>Description <span>(optional)</span></label><textarea id={`${id}-description`} name="description" rows={3} maxLength={2000} value={fields.description} onChange={event => change({ description: event.target.value })} /></div>
            {select("planId", "Goal Plan", options?.plans ?? [], !options || !allowed, value => change({ planId: value, scope: mode === "propose" ? "individual" : "", departmentId: "", teamId: "", ownerId: mode === "propose" ? options?.self?.id ?? "" : "" }, true), "Select Plan")}
          </section>
          <section className={styles.card} aria-labelledby={`${id}-ownership`}>
            <h2 id={`${id}-ownership`}>02 · Scope and ownership</h2>
            <div className={styles.fields}>
              {select("scope", "Goal scope", mode === "propose" ? [{ id: "individual", label: "Individual" }] : options?.scopes ?? [], !options || !planId || mode === "propose", value => change({ scope: value as FormFields["scope"], departmentId: "", teamId: "", ownerId: "" }, true), "Select scope")}
              {scope === "department" && select("departmentId", "Department", options?.departments ?? [], !options, value => change({ departmentId: value, teamId: "", ownerId: "" }, true), "Select Department")}
              {scope === "team" && select("teamId", "Team", options?.teams ?? [], !options, value => change({ teamId: value, departmentId: "", ownerId: "" }, true), "Select Team")}
            </div>
            {mode === "propose" ? <div className={styles.field}><label htmlFor={`${id}-self`}>Accountable owner *</label><input id={`${id}-self`} value={options?.self?.label ?? "Resolving authenticated Employee…"} readOnly aria-describedby={`${id}-self-hint`} /><small id={`${id}-self-hint`}>You · Ownership is locked to your authenticated Employee.</small></div> :
              select("ownerId", "Accountable owner", options?.owners ?? [], !options || !scope || (scope === "department" && !departmentId) || (scope === "team" && !teamId), value => change({ ownerId: value }, true), "Select eligible owner")}
            <small>Eligible owners are based on organizational permissions and reporting relationships{prototype ? " in the shared prototype context" : ""}.</small>
          </section>
          <section className={styles.card} aria-labelledby={`${id}-alignment`}>
            <h2 id={`${id}-alignment`}>03 · Goal alignment</h2>
            {scope === "organization" ? <p>Organization Goals are top-level Goals and cannot have parents.</p> : !scope ? <p>Select a scope first.</p> : <>
              {select("parentId", "Parent Goal", options?.parents ?? [], !options || !ownerId || !allowed, value => change({ parentId: value, standaloneReason: "" }), "Standalone — no parent", false)}
              {fields.parentId ? <div className={styles.alignment}><small>Parent Goal</small><strong>{options?.parents.find(parent => parent.id === fields.parentId)?.label ?? "Parent unavailable"}</strong><span aria-hidden="true">↓</span><small>New Objective</small><b>{fields.title || "New Objective"}</b></div> :
                <div className={styles.field}><label htmlFor={`${id}-reason`}>Standalone alignment justification *</label><textarea id={`${id}-reason`} name="standaloneReason" required rows={3} maxLength={1000} value={fields.standaloneReason} onChange={event => change({ standaloneReason: event.target.value })} placeholder="Explain why a higher-level Goal is not selected." /></div>}
            </>}
          </section>
        </div>
        <div className={styles.column}>
          <section className={styles.card} aria-labelledby={`${id}-settings`}><h2 id={`${id}-settings`}>04 · Initial settings</h2>
            <dl>{[["Lifecycle", "Draft"], ["Approval", "Not submitted"], ["Progress tracking", "Manual check-ins"], ["Aggregation", "Own Key Results"], ["Reported progress", "0% · no KRs"], ["Verified progress", "Unavailable"]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <p className={styles.note}>Alignment does not automatically contribute to parent progress.</p>
          </section>
          <section className={styles.card}><h2>What happens next?</h2><ol><li>Save the Objective as a draft.</li><li>Add measurable Key Results in UI 06.</li><li>Submit for independent approval in UI 09.</li><li>Activate through the approved workflow.</li></ol></section>
          <section className={styles.card}><h2>Creation rules</h2><small>Same Plan and organization · broader parent scope · actual membership · justified standalone Goals</small></section>
        </div>
      </fieldset>
      {message && <p role="alert" className={styles.error} tabIndex={-1}>{message}</p>}
      <footer className={styles.actions}><button type="button" disabled={busy || leaving} onClick={() => navigate(false)}>{leaving ? "Opening…" : uncertain ? "Check Objectives" : "Cancel"}</button><button type="submit" className={styles.primary} disabled={!validSelection || !allowed || frozen}>{busy ? "Saving…" : mode === "propose" ? "Save proposal as draft" : "Create Objective"}</button></footer>
    </form>}
  </main>;
}
