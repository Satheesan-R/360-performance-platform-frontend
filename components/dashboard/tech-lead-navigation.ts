import type { WorkspaceNavigationItem } from "@/components/layout/workspace-shell";

const sections = [
  { slug: "dashboard", label: "Dashboard", short: "DB" },
  { slug: "team", label: "My Team", short: "MT", message: "Team information is unavailable in this workspace." },
  { slug: "assessments", label: "Performance Reviews", short: "PR" },
  { slug: "evaluations", label: "Employee Evaluations", short: "EE", message: "Open Performance Reviews to view and complete your assigned evaluations." },
  { slug: "review-progress", label: "Review Progress", short: "RP", message: "Team-wide review progress is unavailable in this workspace." },
  { slug: "coaching", label: "Feedback & Comments", short: "FC" },
  { slug: "team-performance", label: "Team Performance", short: "TP", message: "Team performance results are unavailable in this workspace." },
] as const;

export const techLeadNavigation: readonly WorkspaceNavigationItem[] = [
  ...sections.map(({ slug, label, short }) => ({ href: `/tech-lead/${slug}`, label, short })),
  { label: "Settings", href: "/settings", short: "ST" },
];

export const techLeadPlaceholderSections = sections.filter((section) => "message" in section);
