"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HistoryAdapter, HistoryEvent, HistoryPage, Options, Query } from "./history.types";
import { mergePage, verifyOptions } from "./history-utils";
const message = (e: unknown) => {
  const code = (e as { code?: string })?.code;
  return ["UNAUTHENTICATED", "FORBIDDEN", "UNAVAILABLE"].includes(code ?? "") ? "History is unavailable or access has changed. Reload authorized Goals." : code === "SIZE_LIMIT" ? "Complete history data exceeds the supported limit." : "History could not be loaded or its snapshot changed. Reload history.";
};
export function useHistoryOptions(adapter: HistoryAdapter, isCurrent: () => boolean, refreshKey: string | number = 0) {
  const [result, setResult] = useState<{ adapter: HistoryAdapter; key: string | number; data?: Options; error?: string } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    Promise.resolve().then(() => { abort.signal.throwIfAborted(); return adapter.options(abort.signal); }).then(o => { if (!abort.signal.aborted && isCurrent()) setResult({ adapter, key: refreshKey, data: structuredClone(verifyOptions(o)) }); }).catch(e => { if (!abort.signal.aborted && isCurrent()) setResult({ adapter, key: refreshKey, error: message(e) }); });
    return () => abort.abort();
  }, [adapter, isCurrent, refreshKey]);
  return result?.adapter === adapter && result.key === refreshKey ? result : null;
}
interface Loaded { key: string; adapter: HistoryAdapter; events: HistoryEvent[]; page?: HistoryPage; options?: Options; error?: string; busy: boolean }
export function useProgressHistory(adapter: HistoryAdapter, goalId: string, q: Query, reload: number, isCurrent: () => boolean) {
  const key = JSON.stringify([goalId, q, reload]), [result, setResult] = useState<Loaded | null>(null);
  const [invalid, setInvalid] = useState<{ adapter: HistoryAdapter; reload: number; error: string } | null>(null);
  const request = useRef<AbortController | null>(null), lock = useRef(false);
  useEffect(() => {
    const abort = new AbortController(); request.current?.abort(); request.current = abort; lock.current = false;
    if (!goalId) return () => abort.abort();
    Promise.resolve().then(async () => {
      const options = verifyOptions(await adapter.options(abort.signal)); abort.signal.throwIfAborted();
      if (!options.goals.some(g => g.id === goalId)) throw Error("Unavailable Goal");
      const page = await adapter.history(goalId, q, abort.signal), events = mergePage([], page, goalId, undefined, q);
      if (!abort.signal.aborted && isCurrent()) { setInvalid(null); setResult({ key, adapter, events, page, options, busy: false }); }
    }).catch(e => { if (!abort.signal.aborted && isCurrent()) { const error = message(e); setInvalid({ adapter, reload, error }); setResult({ key, adapter, events: [], busy: false, error }); } });
    return () => { abort.abort(); request.current?.abort(); };
  }, [adapter, goalId, key, isCurrent, q, reload]);
  const loaded = result?.adapter === adapter && result.key === key ? result : null;
  const more = useCallback(async () => {
    if (lock.current || !loaded?.page || loaded.busy || loaded.page.nextBeforeSequence === null || !isCurrent()) return;
    lock.current = true; const abort = new AbortController(); request.current = abort;
    setResult({ ...loaded, busy: true });
    try {
      const options = verifyOptions(await adapter.options(abort.signal)); abort.signal.throwIfAborted();
      if (!options.goals.some(g => g.id === goalId)) throw Error("Access changed");
      const query = { ...q, beforeSequence: loaded.page.nextBeforeSequence, snapshotThrough: loaded.page.snapshotThrough };
      const page = await adapter.history(goalId, query, abort.signal), events = mergePage(loaded.events, page, goalId, loaded.page.snapshotThrough, query);
      if (!abort.signal.aborted && isCurrent()) { setInvalid(null); setResult({ key, adapter, events, page, options, busy: false }); }
    } catch (e) { if (!abort.signal.aborted && isCurrent()) { const error = message(e); setInvalid({ adapter, reload, error }); setResult({ key, adapter, events: [], busy: false, error }); } }
    finally { if (request.current === abort) lock.current = false; }
  }, [adapter, goalId, isCurrent, key, loaded, q, reload]);
  const invalidated = invalid?.adapter === adapter && invalid.reload === reload;
  return { events: invalidated ? [] : loaded?.events ?? [], page: invalidated ? undefined : loaded?.page, options: invalidated ? undefined : loaded?.options, error: loaded?.error ?? (invalidated ? invalid.error : undefined), loading: !!goalId && !loaded, busy: loaded?.busy ?? false, more };
}
