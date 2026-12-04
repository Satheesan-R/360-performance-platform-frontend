import type { Metadata } from "next";
import EmployeeObjectivesPreview from "@/components/goals/employee-objectives-preview";

export const metadata: Metadata = { title: "Objectives | 360 Performance" };
export default function EmployeeObjectivesPage() { return <EmployeeObjectivesPreview />; }
