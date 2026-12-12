"use client";
import type { HistoryEvent } from "./history.types";
import { format, labels, safeLink, title } from "./history-utils";
import styles from "./history.module.css";
export default function HistoryDetail({ event: e, onSource }: { event: HistoryEvent; onSource?: (source: NonNullable<HistoryEvent["source"]>) => void }) {
  return <section className={`${styles.card} ${styles.detail}`} aria-label="Historical event details">
    <div className={styles.between}><small>{labels[e.category]} · Event #{e.sequence}</small><span className={styles.tag}>Historical record</span></div>
    <h2>{title(e.type)}</h2><p><time dateTime={e.occurredAt}>{new Date(e.occurredAt).toISOString()} (UTC)</time> · {e.actorName ?? "Actor unavailable"}</p>
    <p>Goal version {e.version ?? "Unavailable"} · Approval revision {e.approvalRevision ?? "Unavailable"} · Check-in revision {e.checkInRevision ?? "Unavailable"} · Completion revision {e.completionRevision ?? "Unavailable"}</p>
    {e.restricted && <p className={styles.warning}>Some historical fields are restricted or unavailable.</p>}
    {e.definition && <><h3>Definition at this event</h3><p><strong>{e.definition.title}</strong> · {e.definition.scope}</p><p>{e.definition.description || "No description recorded."}</p></>}
    {e.workflow && <><h3>Workflow transition</h3><p>{e.workflow.from ?? "Unavailable"} → {e.workflow.to ?? "Unavailable"}</p></>}
    {e.measurement && <><h3>{e.measurement.krTitle ?? "Key Result unavailable"}</h3><div className={styles.measurements}>{[["Submitted actual", e.measurement.actual], ["Target", e.measurement.target], ["Baseline", e.measurement.baseline]].map(([label, n]) => <div key={label} className={styles.value}><small>{label}</small><strong>{n ?? "Unavailable"}</strong><span>{e.measurement!.unit ?? "Unit unavailable"}</span></div>)}</div><p>Measurement #{e.measurement.sequence ?? "Unavailable"} · <strong>{e.measurement.status ?? "Definition only"}</strong>{e.measurement.correctsSequence !== null ? ` · Corrects measurement #${e.measurement.correctsSequence}` : ""}</p></>}
    {e.reason !== null && <><h3>Recorded reason / comment</h3><p>{e.reason}</p></>}
    {e.aggregation && <><h3>Aggregation at this event</h3><p>{e.aggregation.mode ? title(e.aggregation.mode) : "Mode unavailable"} · Own KRs {e.aggregation.ownShareBps === null ? "Unavailable" : `${e.aggregation.ownShareBps / 100}%`} · Children {e.aggregation.childShareBps === null ? "Unavailable" : `${e.aggregation.childShareBps / 100}%`}</p>{e.aggregation.contributors.map((c, i) => <p key={i}>{c.title ?? "Contributor unavailable"} — {c.weightBps === null ? "Unavailable" : `${c.weightBps / 100}%`}</p>)}</>}
    <h3>Historical Goal progress</h3>{e.progress ? <div className={styles.progress}>{(["reported", "verified"] as const).map(k => <div key={k} className={`${styles.value} ${k === "verified" ? styles.verified : styles.reported}`}><small>{k === "reported" ? "Reported" : "Verified"}</small><p>{format(e.progress!.before[k])} → <b>{format(e.progress!.after[k])}</b></p>{e.progress!.after[k] !== null && <progress max={100} value={e.progress!.after[k]!} aria-label={`Historical ${k} progress`} />}</div>)}</div> : <p>No authorized historical progress snapshot.</p>}
    {e.evidenceLinks.filter(safeLink).length > 0 && <><h3>Evidence recorded at this event</h3>{e.evidenceLinks.filter(safeLink).map((s, i) => <p key={i}><a href={s} target="_blank" rel="noopener noreferrer">Evidence {i + 1}</a></p>)}</>}
    {e.source && onSource && <button type="button" onClick={() => onSource(e.source!)}>View authorized {e.source.kind === "approval" ? "submitted version" : "completion request"}</button>}
    <p><small>Historical values are not recalculated from the current Goal.</small></p>
  </section>;
}
