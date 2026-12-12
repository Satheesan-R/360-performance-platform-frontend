"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Adapter, Receipt, View } from "./aggregation.types";
import { configKey, verifyView } from "./aggregation-validation";
import AggregationForm from "./aggregation-form";
import styles from "./aggregation.module.css";
interface Props { goalId: string; identityKey: string; adapter: Adapter; refreshKey?: number; isCurrent: () => boolean; onBack: () => void; onCommitted?: () => void | Promise<void> }
export default function AggregationConfiguration(props: Props) { return <Loader key={`${props.identityKey}:${props.goalId}`} {...props} />; }
function Loader({ goalId, adapter, refreshKey = 0, isCurrent, onBack, onCommitted }: Props) {
  const [reload, setReload] = useState(0), [result, setResult] = useState<{ key: string; adapter: Adapter; view?: View; error?: string } | null>(null), [captured, setCaptured] = useState<{ adapter: Adapter; view: View } | null>(null), [saved, setSaved] = useState<Receipt | null>(null);
  const alive = useRef(false), source = useRef(adapter), key = JSON.stringify([goalId, refreshKey, reload]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useLayoutEffect(() => { source.current = adapter; }, [adapter]);
  useEffect(() => {
    const abort = new AbortController();
    Promise.resolve().then(() => { abort.signal.throwIfAborted(); return adapter.get(goalId, abort.signal); }).then(v => { if (!abort.signal.aborted && isCurrent()) setResult({ key, adapter, view: structuredClone(verifyView(v, goalId)) }); }).catch(error => { if (!abort.signal.aborted && isCurrent()) setResult({ key, adapter, error: error?.code === "SIZE_LIMIT" ? "Complete aggregation data exceeds the supported limit." : "Aggregation configuration is unavailable. Retry loading or return to Goal Details." }); });
    return () => abort.abort();
  }, [adapter, goalId, key, isCurrent]);
  const latest = result?.key === key && result.adapter === adapter ? result : null, v = captured?.adapter === adapter ? captured.view : null;
  if (!v && latest?.view && !saved) setCaptured({ adapter, view: latest.view });
  async function committed(receipt: Receipt) {
    const fresh = verifyView(await adapter.get(goalId, new AbortController().signal), goalId);
    if (fresh.version !== receipt.version || !fresh.current || configKey(fresh.current) !== configKey(receipt.configuration)) throw Error("Saved configuration could not be refreshed.");
    if (!alive.current || !isCurrent() || source.current !== adapter) return;
    await onCommitted?.();
    if (alive.current && isCurrent() && source.current === adapter) setSaved(receipt);
  }
  function retry() { setSaved(null); setCaptured(null); setReload(n => n + 1); }
  return <main className={styles.workspace}><header><small>Goal &amp; OKR / Goal Details / Aggregation</small><h1>Configure Aggregation</h1><p>Define how this Goal measures its overall achievement.</p></header>
    {saved ? <section className={styles.card}><h2>Draft configuration saved</h2><p role="status">Business version {saved.version}. Current achievement is unchanged. Submit the revised definition through Goal approvals.</p><button type="button" onClick={onBack}>Back to Goal Details</button><button type="button" onClick={retry}>Reload configuration</button></section> : v ? <><AggregationForm key={`${v.goalId}:${v.version}:${v.approvalRevision}:${reload}`} view={v} adapter={adapter} stale={!latest?.view || JSON.stringify(latest.view) !== JSON.stringify(v)} isCurrent={isCurrent} onBack={onBack} onReload={retry} onSaved={committed} />{latest?.error && <p role="alert">{latest.error}</p>}</> : latest?.error ? <section className={styles.card}><p role="alert">{latest.error}</p><button type="button" onClick={retry}>Retry loading configuration</button><button type="button" onClick={onBack}>Back to Goal Details</button></section> : <p role="status">Loading aggregation configuration…</p>}
  </main>;
}
