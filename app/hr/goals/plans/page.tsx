import type { Metadata } from "next";
import { Suspense } from "react";
import GoalPlansPreview from "@/components/goals/plans-preview";

export const metadata: Metadata = { title: "Goal Plans | 360 Performance" };

export default function GoalPlansPage() {
  return <Suspense fallback={<p role="status">Loading Goal Plans…</p>}><GoalPlansPreview /></Suspense>;
}
