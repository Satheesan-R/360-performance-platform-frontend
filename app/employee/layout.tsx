import type { ReactNode } from "react";
import PersonalGoalsShell from "@/components/goals/personal-goals-shell";

export default function EmployeeLayout({ children }: { children: ReactNode }) {
  return <PersonalGoalsShell>{children}</PersonalGoalsShell>;
}
