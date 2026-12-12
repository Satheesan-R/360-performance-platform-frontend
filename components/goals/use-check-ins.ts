"use client";

import { useEffect, useState } from "react";
import type { CheckInAdapter, Workspace } from "./check-ins.types";
import { verifyCheckIns } from "./check-in-validation";
const current = () => true;
export function useCheckIns(adapter: CheckInAdapter, employeeId: string, refreshKey = 0, isCurrent: () => boolean = current) {
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; adapter: CheckInAdapter; data?: Workspace; error?: string } | null>(null);
  const key = JSON.stringify([employeeId, refreshKey, reload]);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => { controller.signal.throwIfAborted(); return adapter.list(controller.signal); }).then(value => {
      if (controller.signal.aborted || !isCurrent()) return;
      setResult({ key, adapter, data: structuredClone(verifyCheckIns(value, employeeId)) });
    }).catch(error => {
      if (controller.signal.aborted || !isCurrent()) return;
      const code = (error as { code?: string })?.code;
      setResult({ key, adapter, error: ["UNAUTHENTICATED", "FORBIDDEN"].includes(code ?? "") ? "Your accountable Employee context is unavailable or access is denied." : code === "SIZE_LIMIT" ? "The complete check-in workspace exceeds the supported limit. No partial results are shown." : "Unable to load authorized check-ins. Please try again." });
    });
    return () => controller.abort();
  }, [adapter, employeeId, key, isCurrent]);
  const latest = result?.key === key && result.adapter === adapter ? result : null;
  return { data: latest?.data, loading: !latest, error: latest?.error, retry() { setReload(value => value + 1); } };
}
