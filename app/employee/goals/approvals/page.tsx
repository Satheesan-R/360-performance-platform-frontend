import type { Metadata } from "next";
import GoalApprovalsPreview from "@/components/goals/goal-approvals-preview";

export const metadata: Metadata = { title: "Goal Approvals | 360 Performance" };
export default async function Page({ searchParams }: { searchParams: Promise<{ submissionId?: string | string[] }> }) {
  const query = await searchParams;
  return <GoalApprovalsPreview submissionId={typeof query.submissionId === "string" ? query.submissionId : undefined} />;
}
