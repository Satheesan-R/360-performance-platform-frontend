"use client";
import { verifiedLabel } from "./overview-utils";

import { useEffect, useRef, useState } from "react";
import type { DetailAdapter, GoalDetail, KeyResult } from "./key-results.types";
import { displayProgress, editable, isGoalDetail, lockReason, validDefinition } from "./key-result-validation";
import KeyResultForm from "./key-result-form";
import styles from "./goal-details.module.css";
import type { ReactNode } from "react";

interface Props {
  goalId: string; identityKey: string; adapter: DetailAdapter; isCurrent: () => boolean;
  onBack: () => void; onParent?: (id: string) => void; onChanged?: (goal: GoalDetail) => void | Promise<void>;
  refreshKey?: number; approvalActions?: (goal: GoalDetail) => ReactNode;
  checkInActions?: (goalId: string, krId?: string) => ReactNode;
  completionActions?: (goalId: string) => ReactNode;
  historyActions?: (goalId: string) => ReactNode;
  onConfigureAggregation?: (id: string) => void;
}
export default function GoalDetails(props: Props) { return <Workspace key={`${props.identityKey}:${props.goalId}`} {...props} />; }
export function Workspace({ goalId, adapter, isCurrent, onBack, onParent, onChanged, refreshKey = 0, approvalActions, checkInActions, completionActions, historyActions, onConfigureAggregation }: Props) {
  const [goal, setGoal] = useState<GoalDetail | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [retry, setRetry] = useState(0), [notice, setNotice] = useState("");
  const [loadedRevision, setLoadedRevision] = useState(-1);
  const [editor, setEditor] = useState<"add" | KeyResult | null>(null);
  const [editorVersion, setEditorVersion] = useState<number | null>(null);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => { controller.signal.throwIfAborted(); return adapter.get(goalId, controller.signal); }).then(value => {
      if (controller.signal.aborted || !isCurrent()) return;
      if (!isGoalDetail(value, goalId)) throw Error("Unexpected Goal detail");
      setGoal(value); setError(""); setLoadedRevision(refreshKey);
    }).catch(cause => {
      if (controller.signal.aborted || !isCurrent()) return;
      const code = (cause as { code?: string })?.code;
      setError(code === "UNAUTHENTICATED" ? "Sign in to access your Goal workspace." : code === "FORBIDDEN" ? "You do not have access to this Goal." :
        ["GOAL_UNAVAILABLE", "KR_UNAVAILABLE"].includes(code ?? "") ? "Goal unavailable. It may be missing or inaccessible." : "Unable to retrieve this Goal. Please try again.");
    }).finally(() => { if (!controller.signal.aborted && isCurrent()) setLoading(false); });
    return () => controller.abort();
  }, [goalId, adapter, isCurrent, retry, refreshKey]);
  function refresh() { setEditor(null); setLoading(true); setError(""); setRetry(value => value + 1); }
  function saved(value: GoalDetail) {
    if (!mounted.current || !isCurrent()) return;
    setEditor(null); setGoal(value); setLoadedRevision(refreshKey); setNotice("Key Result saved.");
    Promise.resolve().then(() => { if (mounted.current && isCurrent()) return onChanged?.(value); }).catch(() => {
      if (mounted.current && isCurrent()) setNotice("Key Result saved. Other views could not refresh; reload without resubmitting.");
    });
  }
  function beginEditor(value: "add" | KeyResult) { setEditorVersion(goal?.version ?? null); setEditor(value); }
  if (editor && goal) {
    const changed = loadedRevision !== refreshKey || editorVersion !== goal.version || !!error;
    return <>{changed && <p role="alert">The Goal is refreshing or changed while you were editing. Your inputs are preserved; return to Goal Details before saving against a different version.</p>}
      <KeyResultForm key={editor === "add" ? "add" : editor.id} goal={changed ? { ...goal, access: { addKR: false } } : goal} kr={editor === "add" ? undefined : changed ? { ...editor, canEdit: false } : editor}
        adapter={adapter} isCurrent={isCurrent} onSaved={saved} onCancel={refresh} /></>;
  }
  return <main className={styles.details}>
    <p className={styles.crumb}>Goal &amp; OKR / Objectives / Goal Details</p>
    <button type="button" className={styles.back} onClick={onBack}>← Objectives</button>
    {notice && <p className={styles.success} role="status">{notice}</p>}
    {loading || (!error && loadedRevision !== refreshKey) ? <section className={styles.card} aria-busy="true"><p role="status">Loading Goal…</p></section> : error ? <section className={styles.card}>
      {goal && <p>Previously loaded data is hidden until the Goal can be refreshed.{notice ? " Your save remains recorded." : ""}</p>}
      <p className={styles.error} role="alert">{error}</p><button type="button" onClick={refresh}>Retry loading Goal</button>
    </section> : goal ? <>
      <header><h1>{goal.title}</h1><p>{goal.description || "No description provided."}</p><div className={styles.tags}><span>{label(goal.scope)}</span><span>{label(goal.status)}</span><span>Approval: {label(goal.approval)}</span></div></header>
      {approvalActions?.(goal)}
      {checkInActions?.(goal.id)}
      {completionActions?.(goal.id)}
      {historyActions?.(goal.id)}
      <div className={styles.grid}>
        <section className={styles.card}><h2>Goal information</h2><dl>
          <div><dt>Goal Plan</dt><dd>{goal.planTitle ?? "Unavailable"}</dd></div><div><dt>Plan status</dt><dd>{label(goal.planStatus)}</dd></div>
          <div><dt>Accountable owner</dt><dd>{goal.ownerName ?? "Unavailable"}</dd></div><div><dt>Aggregation</dt><dd>{label(goal.aggregationMode)}</dd></div>
          <div><dt>Business version</dt><dd>{Number.isSafeInteger(goal.version) && Number(goal.version) > 0 ? goal.version : "Unavailable"}</dd></div>
        </dl>{goal.access.viewAggregation && <button type="button" disabled={!onConfigureAggregation} onClick={() => onConfigureAggregation?.(goal.id)}>{goal.access.configureAggregation ? "Configure Aggregation" : "View Aggregation"}</button>}<div className={styles.alignment}>
          {goal.parent && goal.alignment === "aligned" ? <><small>Parent Goal</small><button type="button" className={styles.back} disabled={!onParent} onClick={() => onParent?.(goal.parent!.id)}>{goal.parent.title}</button><small aria-hidden="true">↓</small><small>Current Objective</small><strong>{goal.title}</strong></> :
            <><small>Goal alignment</small><strong>{goal.alignment === "root" ? "Organization root" : goal.alignment === "standalone" ? "Standalone Goal" : "Alignment unavailable"}</strong>{goal.alignment === "standalone" && <p>{goal.standaloneReason ?? "Justification unavailable"}</p>}</>}
        </div></section>
        <section className={styles.card}><h2>Goal progress</h2><Progress name="Reported progress" value={goal.reportedProgress} /><Progress name="Verified progress" value={goal.verifiedProgress} unverified={goal.unverified} verified />
          <p className={styles.note}>Reported and verified progress are separate. Key Result definitions do not count as achievements.</p><dl><div><dt>Tracking</dt><dd>Manual check-ins</dd></div></dl>
        </section>
      </div>
      <section className={styles.card} aria-label="Key Results"><div className={styles.line}><div><h2>Key Results ({goal.keyResults.length})</h2><p>Define measurable outcomes before submitting a Goal for approval.</p></div><button type="button" className={styles.primary} disabled={!editable(goal)} onClick={() => beginEditor("add")}>+ Add Key Result</button></div>
        {lockReason(goal) && <p className={styles.note}>{lockReason(goal)}</p>}
        {!goal.keyResults.length && <p className={styles.empty}>No Key Results available for this Goal.</p>}
        {goal.keyResults.map(kr => <article key={kr.id} className={styles.kr} aria-label={`Key Result: ${kr.title}`}>
          <div className={styles.line}><strong>{kr.title}</strong><button type="button" disabled={!editable(goal, kr)} onClick={() => beginEditor(kr)}>Edit</button></div>
          <p>{validDefinition(kr) ? `${kr.type} · ${kr.baseline} → ${kr.target} ${kr.unit}` : "Measurement definition unavailable"}</p>
          <div className={styles.fields}><Progress name={`Reported: ${kr.title}`} value={kr.reportedProgress} compact /><Progress name={`Verified: ${kr.title}`} value={kr.verifiedProgress} unverified={kr.unverified} verified compact /></div>
          <p>Actual: {actual(kr.reportedActual)} · Accepted actual: {actual(kr.verifiedActual)} · Evidence {kr.evidenceRequired === true ? "required" : kr.evidenceRequired === false ? "optional" : "policy unavailable"}</p>
          <small>{kr.hasCheckIns === true ? "Measurement locked after check-in" : kr.hasCheckIns !== false ? "Check-in history unavailable — measurement locked" : editable(goal, kr) ? "No check-ins recorded" : "Definition read-only · no check-ins recorded"}</small>
          {checkInActions?.(goal.id, kr.id)}
        </article>)}
      </section><button type="button" onClick={refresh}>Reload Goal</button>
    </> : <p role="alert">Goal unavailable.</p>}
  </main>;
}
const actual = (value: number | null) => typeof value === "number" && Number.isFinite(value) ? value : "Unavailable";
const label = (value: string | null) => value ? value.replaceAll("_", " ").replace(/^./, first => first.toUpperCase()) : "Unavailable";
function Progress({ name, value, unverified, verified = false, compact = false }: { name: string; value: number | null; unverified?: boolean; verified?: boolean; compact?: boolean }) {
  const text = verifiedLabel(value, verified && unverified, displayProgress(value));
  return <div className={`${verified ? styles.verified : styles.reported} ${compact ? styles.compact : ""}`}><div className={styles.line}><span>{compact ? verified ? "Verified" : "Reported" : name}</span><strong>{text}</strong></div>
    {text !== "Unavailable" && <div className={styles.track} role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value!} aria-valuetext={text}><div style={{ width: `${value}%` }} /></div>}
  </div>;
}
