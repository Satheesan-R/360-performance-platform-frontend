import type { Metadata } from "next";
import { Suspense } from "react";
import GoalPlansPreview from "@/components/goals/plans-preview";

export const metadata: Metadata = { title: "Goal Plan Details | 360 Performance" };

export default async function GoalPlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense fallback={<p role="status">Loading Goal Plan…</p>}><GoalPlansPreview id={id} /></Suspense>;
}
