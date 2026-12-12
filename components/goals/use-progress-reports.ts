"use client";
import { useEffect, useRef, useState } from "react";
import type { Query, Report, ReportAdapter } from "./reports.types";
import { assertReport, validateQuery } from "./reports-utils";
type Result = { key: string; adapter: ReportAdapter; data?: Report; error?: string };
export function useProgressReports(adapter: ReportAdapter, query: Query, refreshKey: number, isCurrent: () => boolean) {
  const [result, setResult] = useState<Result | null>(null), [retry, setRetry] = useState(0);
  const key = JSON.stringify([query, refreshKey, retry]);
  const current = result?.key === key && result.adapter === adapter ? result : null;
  const live = useRef({ key, adapter });
  useEffect(() => { live.current = { key, adapter }; }, [key, adapter]);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => {
      controller.signal.throwIfAborted(); if (!isCurrent()) throw Error("Session changed");
      return adapter.get(validateQuery(query), controller.signal);
    }).then(data => {
      if (!controller.signal.aborted && isCurrent() && live.current.key === key && live.current.adapter === adapter) setResult({ key, adapter, data: structuredClone(assertReport(data, query)) });
    }).catch(() => {
      if (!controller.signal.aborted && isCurrent() && live.current.key === key && live.current.adapter === adapter) setResult({ key, adapter, error: "The authorized report is unavailable. No partial results are shown. Check your filters or refresh the report." });
    });
    return () => controller.abort();
  }, [adapter, query, key, isCurrent]);
  return { data: isCurrent() ? current?.data : undefined, error: current?.error, busy: !current, retry: () => setRetry(n => n + 1), requestKey: key };
}
