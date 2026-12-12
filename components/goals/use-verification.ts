"use client";
import { useEffect, useRef, useState } from "react";
import type { VerificationAdapter, VerificationWorkspace } from "./verification.types";
import { verifyWorkspace } from "./verification-validation";
export function useVerification(adapter: VerificationAdapter, employeeId: string, refreshKey: number, isCurrent: () => boolean) {
  const [retry, setRetry] = useState(0), [result, setResult] = useState<{ key: string; adapter: VerificationAdapter; data?: VerificationWorkspace; error?: string } | null>(null);
  const key = JSON.stringify([employeeId, refreshKey, retry]), alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const abort = new AbortController();
    Promise.resolve().then(() => { abort.signal.throwIfAborted(); return adapter.list(abort.signal); }).then(w => {
      if (!abort.signal.aborted && isCurrent()) setResult({ key, adapter, data: structuredClone(verifyWorkspace(w, employeeId)) });
    }).catch(error => {
      if (abort.signal.aborted || !isCurrent()) return;
      setResult({ key, adapter, error: ["UNAUTHENTICATED", "FORBIDDEN"].includes(error?.code) ? "Your Employee context is unavailable or access is denied." : error?.code === "SIZE_LIMIT" ? "Complete verification data exceeds the supported limit. No partial counts are shown." : "Unable to load authorized verification records." });
    });
    return () => abort.abort();
  }, [adapter, employeeId, key, isCurrent]);
  const latest = result?.key === key && result.adapter === adapter ? result : null;
  return { data: latest?.data, loading: !latest, error: latest?.error, retry() { setRetry(n => n + 1); }, async refresh() {
    const w = verifyWorkspace(await adapter.list(new AbortController().signal), employeeId);
    if (alive.current && isCurrent()) setResult({ key, adapter, data: structuredClone(w) });
  } };
}
