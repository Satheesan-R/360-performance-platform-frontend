import type { Metadata } from "next";
import GoalDetailsPreview from "@/components/goals/goal-details-preview";

export const metadata: Metadata = { title: "Goal Details | 360 Performance" };
export default async function EmployeeGoalDetailsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  const { id } = await params;
  const query = await searchParams;
  return <GoalDetailsPreview id={id} role="employee" fromMyGoals={query.from === "my-goals"} fromCheckIns={query.from === "check-ins"} />;
}
