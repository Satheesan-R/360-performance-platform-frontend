import type { Metadata } from "next";
import GoalOverviewPreview from "@/components/goals/overview-preview";

export const metadata: Metadata = { title: "Goal & OKR Overview | 360 Performance" };

export default function GoalOverviewPage() {
  return <GoalOverviewPreview />;
}
