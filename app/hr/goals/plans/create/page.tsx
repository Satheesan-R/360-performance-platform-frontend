import type { Metadata } from "next";
import { Suspense } from "react";
import CreateGoalPlanPreview from "@/components/goals/create-plan-preview";

export const metadata: Metadata = { title: "Create Goal Plan | 360 Performance" };

export default function CreateGoalPlanPage() {
  return <Suspense fallback={<p role="status">Loading Create Goal Plan…</p>}><CreateGoalPlanPreview /></Suspense>;
}
