import type { Metadata } from "next";
import ProgressHistoryPreview from "@/components/goals/progress-history-preview";
export const metadata: Metadata = { title: "Progress History | 360 Performance" };
export default async function Page({ searchParams }: { searchParams: Promise<{ goalId?: string | string[] }> }) {
  const query = await searchParams;
  return <ProgressHistoryPreview initialGoalId={typeof query.goalId === "string" && query.goalId.length <= 256 ? query.goalId : ""} />;
}
