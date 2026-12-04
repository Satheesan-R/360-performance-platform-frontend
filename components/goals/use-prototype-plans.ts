"use client";

import { useSyncExternalStore } from "react";
import { prototypePlanStore } from "./prototype-plans";

const serverSnapshot = () => 0;

export function usePrototypePlansRevision(): number {
  // Session resets publish a revision too, invalidating pending UI 01–04 projections.
  return useSyncExternalStore(prototypePlanStore.subscribe, prototypePlanStore.getSnapshot, serverSnapshot);
}
