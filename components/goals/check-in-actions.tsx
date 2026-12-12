"use client";
import type { CheckInGoal, CheckInSelection } from "./check-ins.types";
import styles from "./check-ins.module.css";
export default function CheckInActions({ goal, krId, onOpen }: { goal?: CheckInGoal; krId?: string; onOpen: (selection: CheckInSelection) => void }) {
  if (!goal) return null;
  const kr = goal.keyResults?.find(k => k.id === krId);
  if (!krId) return <div className={styles.actions}><button type="button" onClick={() => onOpen({ goalId: goal.id })}>Check-ins and history</button></div>;
  if (!kr) return null;
  const latest = kr.history?.at(-1);
  return <div className={styles.actions} aria-label={`Check-in actions: ${kr.title}`}>
    <button type="button" disabled={!kr.canCheckIn} onClick={() => onOpen({ goalId: goal.id, krId: kr.id })}>New check-in</button>
    <button type="button" disabled={!kr.canCheckIn || !latest} onClick={() => onOpen({ goalId: goal.id, krId: kr.id, correctsId: latest!.id })}>Correct latest</button>
    {!kr.canCheckIn && <small>{kr.blocker ?? "Check-ins unavailable."}</small>}
  </div>;
}
