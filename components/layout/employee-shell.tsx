import type { ReactNode } from "react";
import WorkspaceShell, { type WorkspaceNavigationItem } from "./workspace-shell";

const navigation: WorkspaceNavigationItem[] = [
  { label: "Dashboard", href: "/employee/dashboard", short: "DB" },
  { label: "My Profile", href: "/employee/profile", short: "MP", comingSoon: true },
  { label: "Goals", href: "/employee/goals", short: "GL", comingSoon: true },
  { label: "My Reviews", href: "/employee/reviews", short: "RV" },
  { label: "Feedback", href: "/employee/feedback", short: "FB", comingSoon: true },
  { label: "Development", href: "/employee/development", short: "DV", comingSoon: true },
  { label: "Settings", href: "/settings", short: "ST" },
];

export default function EmployeeShell({ children }: { children: ReactNode }) {
  return (
    <WorkspaceShell
      role="employee"
      title="Employee workspace"
      description="Your performance and growth"
      initials="ME"
      navigation={navigation}
    >
      {children}
    </WorkspaceShell>
  );
}
