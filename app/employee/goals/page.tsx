import type { Metadata } from "next";
import MyGoalsPreview from "@/components/goals/my-goals-preview";

export const metadata: Metadata = { title: "My Goals | 360 Performance" };
export default function Page() { return <MyGoalsPreview />; }
