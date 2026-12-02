import type { ReactNode } from "react";
import WorkspaceShell, { type WorkspaceNavigationItem } from "./workspace-shell";

const navigation: WorkspaceNavigationItem[] = [
  { label: "Dashboard", href: "/hr/dashboard", short: "DB" },
  { label: "Employee Onboarding", href: "/hr/onboarding", short: "EO" },
  { label: "Organization", href: "/hr/organization", short: "OR" },
  { label: "Performance Framework", href: "/hr/performance-framework", short: "PF" },
  { label: "Review Cycles", href: "/hr/review-cycles", short: "RC" },
  { label: "Goals & OKRs", href: "/hr/goals", short: "GL" },
  { label: "My Reviews", href: "/hr/assigned-reviews", short: "MR" },
  { label: "Normalisation", href: "/hr/normalisation", short: "NO", comingSoon: true },
  { label: "Promotion & Development", href: "/hr/promotion-development", short: "PD", comingSoon: true },
  { label: "Analytics", href: "/hr/analytics", short: "AN", comingSoon: true },
  { label: "Audit", href: "/hr/audit", short: "AU", comingSoon: true },
];

export default function HrShell({ children }: { children: ReactNode }) {
  return (
    <WorkspaceShell role="hr" title="Human Resources" initials="HR" navigation={navigation}>
      {children}
    </WorkspaceShell>
  );
}
