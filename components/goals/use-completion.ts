"use client";
import { useEffect, useRef, useState } from "react";
import type { Adapter, Workspace } from "./completion.types";
import { verifyWorkspace } from "./completion-validation";
export function useCompletion(adapter: Adapter, employeeId: string, refreshKey: number, isCurrent: () => boolean) {
  const [retry, setRetry] = useState(0), [result, setResult] = useState<{ key: string; adapter: Adapter; data?: Workspace; error?: string } | null>(null);
  const key = JSON.stringify([employeeId, refreshKey, retry]), alive = useRef(false), latestKey = useRef(key);
  useEffect(() => { latestKey.current = key; }, [key]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const abort = new AbortController();
    Promise.resolve().then(() => { abort.signal.throwIfAborted(); return adapter.load(abort.signal); }).then(w => {
      if (!abort.signal.aborted && isCurrent()) setResult({ key, adapter, data: structuredClone(verifyWorkspace(w, employeeId)) });
    }).catch(error => {
      if (!abort.signal.aborted && isCurrent()) setResult({ key, adapter, error: ["UNAUTHENTICATED", "FORBIDDEN"].includes(error?.code) ? "Your Employee context is unavailable or access is denied." : error?.code === "SIZE_LIMIT" ? "Complete completion data exceeds the supported limit. No partial counts are shown." : "Unable to load authorized completion records." });
    });
    return () => abort.abort();
  }, [adapter, employeeId, key, isCurrent]);
  const current = result?.key === key && result.adapter === adapter ? result : null;
  return { data: current?.data, loading: !current, error: current?.error, retry() { setRetry(n => n + 1); }, async refresh() {
    const data = structuredClone(verifyWorkspace(await adapter.load(new AbortController().signal), employeeId));
    if (alive.current && isCurrent()) setResult({ key: latestKey.current, adapter, data });
  } };
}
