"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser, getDashboardPath, getToken } from "@/lib/auth";
import { prototypePlanStore } from "./prototype-plans";
import { personalGoalRoles } from "./prototype-goal-eligibility";

let snapshot = "pending";
let epoch = 0;
let observing = false;
let synchronizing = false;
const listeners = new Set<() => void>();
const serverSnapshot = () => "pending";

export function getGoalsSessionSnapshot(): string { return snapshot; }

function synchronizeSession(force = false) {
  if (synchronizing) return;
  synchronizing = true;
  try {
    const user = getCurrentUser();
    const actorRole = user && personalGoalRoles.find(role => role === user.role);
    const actor = getToken() && user?.id && actorRole ? JSON.stringify([user.id, actorRole]) : null;
    const next = actor ? `${user!.role}:${epoch}:${actor}` : `anonymous:${epoch}`;
    if (!force && next === snapshot) return;
    if (force) epoch++;
    snapshot = actor ? `${user!.role}:${epoch}:${actor}` : `anonymous:${epoch}`;
    // Clear shared drafts and records BEFORE publishing a new identity to React.
    prototypePlanStore.setContext(actor ? snapshot : null, actor && user && actorRole ? { id: user.id, email: user.email, role: actorRole } : null);
    listeners.forEach(listener => listener());
  } finally { synchronizing = false; }
}

export function subscribeGoalsSession(listener: () => void): () => void {
  listeners.add(listener);
  if (!observing) {
    observing = true;
    // Observe for the module lifetime, including logout while outside Goal routes.
    // No token is captured in a closure and no global auth behavior is changed.
    const changed = (event: Event) => {
      if (event.type === "storage") {
        const key = (event as StorageEvent).key;
        if (key !== null && key !== "performance_platform_token" && key !== "performance_platform_user") return;
      }
      synchronizeSession(true);
    };
    window.addEventListener("performance-auth-change", changed);
    window.addEventListener("storage", changed);
  }
  synchronizeSession();
  return () => { listeners.delete(listener); };
}

export function useGoalsSession(role: "hr" | "employee" | "personal" = "hr"): string | null {
  const router = useRouter();
  const current = useSyncExternalStore(subscribeGoalsSession, getGoalsSessionSnapshot, serverSnapshot);
  const allowed = role === "personal" ? personalGoalRoles.some(value => current.startsWith(`${value}:`)) : current.startsWith(`${role}:`);
  useEffect(() => {
    if (current === "pending" || allowed) return;
    const user = getCurrentUser();
    router.replace(getToken() && user ? getDashboardPath(user.role) : "/login");
  }, [current, router, allowed]);
  return allowed ? current : null;
}
