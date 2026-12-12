import type { Metadata } from "next";
import GoalDetailsPreview from "@/components/goals/goal-details-preview";

export const metadata: Metadata = { title: "Goal Details | 360 Performance" };
export default async function GoalDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GoalDetailsPreview id={id} />;
}
