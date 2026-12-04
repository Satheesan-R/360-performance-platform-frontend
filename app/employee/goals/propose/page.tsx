import type { Metadata } from "next";
import { Suspense } from "react";
import CreateObjectivePreview from "@/components/goals/create-objective-preview";

export const metadata: Metadata = { title: "Propose Individual Objective | 360 Performance" };
export default function ProposeObjectivePage() {
  return <Suspense fallback={<p role="status">Loading proposal…</p>}><CreateObjectivePreview mode="propose" /></Suspense>;
}
