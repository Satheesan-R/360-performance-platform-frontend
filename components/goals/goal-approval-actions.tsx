"use client";

import type { GoalApprovalRow } from "./approvals.types";
import { goalActionError, validRevision, validVersion } from "./approval-validation";
import type { ApprovalController } from "./use-goal-approvals";
import styles from "./approvals.module.css";

export default function GoalApprovalActions({ row, controller, onReview, version }: { row?: GoalApprovalRow; controller: ApprovalController; onReview?: (id?: string) => void; version?: number | null }) {
  if (!row) return null;
  const disabled = controller.busy || controller.blocked || controller.loading || (version !== undefined && version !== row.version);
  async function run(action: "submit" | "activate") {
    if (disabled || goalActionError(row!, action) || !validVersion(row!.version) || !validRevision(row!.approvalRevision)) return;
    if (!window.confirm(action === "submit" ? `Submit “${row!.title}”, business version ${row!.version}, for independent approval?` : `Activate the exact approved business version ${row!.version} of “${row!.title}”?`)) return;
    await controller.mutate(row!.id, action, { expectedVersion: row!.version, expectedApprovalRevision: row!.approvalRevision });
  }
  return <div className={styles.goalActions} aria-label={`Approval actions: ${row.title}`}>
    {row.blocker && <p className={styles.muted}>{row.blocker}</p>}
    <div className={styles.actions}>
      {row.canSubmit && <button type="button" disabled={disabled} onClick={() => void run("submit")}>Submit for approval</button>}
      {row.canActivate && <button type="button" disabled={disabled} onClick={() => void run("activate")}>Activate Goal</button>}
      {onReview && <button type="button" disabled={controller.busy} onClick={() => onReview(row.currentSubmissionId ?? undefined)}>{row.currentSubmissionId ? "View pending submission" : "Approval workspace"}</button>}
    </div>
  </div>;
}
