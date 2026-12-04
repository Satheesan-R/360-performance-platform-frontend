import type { Metadata } from "next";
import { Suspense } from "react";
import CreateObjectivePreview from "@/components/goals/create-objective-preview";

export const metadata: Metadata = { title: "Create Objective | 360 Performance" };
export default function CreateObjectivePage() {
  return <Suspense fallback={<p role="status">Loading Create Objective…</p>}><CreateObjectivePreview /></Suspense>;
}
