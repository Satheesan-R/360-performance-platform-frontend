"use client";

import { useEffect, useRef, useState } from "react";
import type { Action, ApprovalAdapter, Mutation, Workspace } from "./approvals.types";
import { verifyWorkspace } from "./approval-validation";

export function useGoalApprovals(adapter: ApprovalAdapter, employeeId: string, refreshKey = 0, isCurrent: () => boolean = alwaysCurrent) {
  const [result, setResult] = useState<{ key: string; adapter: ApprovalAdapter; data?: Workspace; error?: string } | null>(null);
  const [reload, setReload] = useState(0), [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false);
  const [notice, setNotice] = useState(""), [actionError, setActionError] = useState("");
  const [outcomeOrigin, setOutcomeOrigin] = useState({ adapter, employeeId });
  const lock = useRef(false), alive = useRef(false), token = useRef(0);
  const operation = useRef<object | null>(null), origin = useRef({ adapter, employeeId });
  const acknowledgedReload = useRef(0);
  const source = useRef({ adapter, employeeId });
  const sameOrigin = outcomeOrigin.adapter === adapter && outcomeOrigin.employeeId === employeeId;
  const key = JSON.stringify([employeeId, refreshKey, reload]);
  const current = result?.key === key && result.adapter === adapter ? result : null;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { source.current = { adapter, employeeId }; return () => { operation.current = null; lock.current = false; }; }, [adapter, employeeId]);
  useEffect(() => {
    const controller = new AbortController(), request = ++token.current;
    Promise.resolve().then(() => { controller.signal.throwIfAborted(); return adapter.list(controller.signal); }).then(value => {
      if (controller.signal.aborted || request !== token.current || !isCurrent()) return;
      setResult({ key, adapter, data: structuredClone(verifyWorkspace(value, employeeId)) });
      if (origin.current.adapter !== adapter || origin.current.employeeId !== employeeId) {
        operation.current = null; lock.current = false; setBusy(false); setNotice(""); setActionError("");
        origin.current = { adapter, employeeId };
        setOutcomeOrigin({ adapter, employeeId });
        setUncertain(false);
      }
      // A successful read permits a deliberate new action; no write is replayed.
      if (acknowledgedReload.current !== reload) { acknowledgedReload.current = reload; setUncertain(false); }
    }).catch(error => {
      if (controller.signal.aborted || request !== token.current || !isCurrent()) return;
      const code = (error as { code?: string })?.code;
      setResult({ key, adapter, error: code === "SIZE_LIMIT" ? "The complete approval workspace exceeds 2,000 rows. No partial results are shown." :
        ["UNAUTHENTICATED", "FORBIDDEN"].includes(code ?? "") ? "Your accountable Employee context is unavailable or access is denied." : "Could not load the authorized approval workspace." });
    });
    return () => controller.abort();
  }, [adapter, employeeId, key, reload, isCurrent]);
  // Adapter changes invalidate an in-flight write even if a consumer forgets to remount.
  async function mutate(goalId: string, action: Action, input: Mutation): Promise<boolean> {
    if (lock.current || uncertain || actionError || !current?.data || !isCurrent()) return false;
    lock.current = true; setBusy(true); setActionError(""); setNotice("");
    const op = {}; operation.current = op;
    const active = () => alive.current && source.current.adapter === adapter && source.current.employeeId === employeeId && operation.current === op && isCurrent();
    try {
      const receipt = await adapter.mutate(goalId, action, input);
      if (!receipt || typeof receipt.simulated !== "boolean") throw Error("Unconfirmed receipt");
      if (!active()) return false;
      setNotice(action === "decide" ? "Decision recorded. Approval does not automatically activate the Goal." : action === "activate" ? "Approved Goal activated." : action === "withdraw" ? "Submission withdrawn. Its historical snapshot is preserved." : "Exact Goal version submitted for independent approval.");
      setReload(value => value + 1);
      return true;
    } catch (error) {
      if (!active()) return false;
      const definite = (error as { confirmedNoWrite?: boolean })?.confirmedNoWrite === true;
      setUncertain(!definite);
      setActionError(definite ? "Action was not recorded. Reload to check current eligibility and versions before trying again." : "Action outcome is uncertain. Reload and inspect the current state before attempting another write.");
      return false;
    } finally {
      if (operation.current === op) { lock.current = false; if (active()) setBusy(false); operation.current = null; }
    }
  }
  return { data: current?.data, error: current?.error, loading: !current, busy: sameOrigin && busy, uncertain: sameOrigin && uncertain, blocked: sameOrigin && (uncertain || !!actionError), notice: sameOrigin ? notice : "", actionError: sameOrigin ? actionError : "", mutate,
    retry() { if (!lock.current) { setActionError(""); setReload(value => value + 1); } } };
}
const alwaysCurrent = () => true;
export type ApprovalController = ReturnType<typeof useGoalApprovals>;
