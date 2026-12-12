"use client";
import { useCallback, useMemo } from "react";
import AchievementVerification from "./achievement-verification";
import { prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";
export default function AchievementVerificationPreview() {
  const session = useGoalsSession("personal"), revision = usePrototypePlansRevision();
  const adapter = useMemo(() => prototypePlanStore.verificationAdapterForContext(session), [session]);
  const isCurrent = useCallback(() => !!session && getGoalsSessionSnapshot() === session, [session]);
  const self = session ? prototypePlanStore.getPersonalSelf() : null;
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  if (!self) return <p role="alert">Your accountable Employee context is unavailable or access is denied.</p>;
  return <AchievementVerification adapter={adapter} identityKey={session} employeeId={self.id} refreshKey={revision} isCurrent={isCurrent} />;
}
