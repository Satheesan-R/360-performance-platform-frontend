"use client";
import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import AggregationConfiguration from "./aggregation-configuration";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";
export default function AggregationConfigurationPreview({ id, role = "hr", from }: { id: string; role?: "hr" | "employee"; from?: string }) {
  const router = useRouter(), session = useGoalsSession(role === "hr" ? "hr" : "personal"), revision = usePrototypePlansRevision();
  const adapter = useMemo(() => prototypePlanStore.aggregationAdapterForContext(session), [session]);
  const isCurrent = useCallback(() => !!session && getGoalsSessionSnapshot() === session, [session]);
  const suffix = from === "my-goals" || from === "check-ins" ? `?from=${from}` : "";
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <AggregationConfiguration goalId={id} identityKey={session} adapter={adapter} refreshKey={revision} isCurrent={isCurrent} onBack={() => { if (isCurrent()) router.push(`${role === "hr" ? "/hr" : "/employee"}/goals/objectives/${encodeURIComponent(id)}${suffix}`); }} />;
}
