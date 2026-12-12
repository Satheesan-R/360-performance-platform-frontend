import type { Metadata } from "next";
import CompletionRequestsPreview from "@/components/goals/completion-requests-preview";
export const metadata: Metadata = { title: "Completion Requests | 360 Performance" };
export default async function Page({ searchParams }: { searchParams: Promise<{ goalId?: string | string[]; requestId?: string | string[] }> }) {
  const query = await searchParams;
  return <CompletionRequestsPreview initialGoalId={typeof query.goalId === "string" && query.goalId.length <= 256 ? query.goalId : ""} initialRequestId={typeof query.requestId === "string" && query.requestId.length <= 256 ? query.requestId : ""} />;
}
