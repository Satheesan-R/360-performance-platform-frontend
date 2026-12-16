import type { WorkspaceNavigationItem } from "@/components/layout/workspace-shell";

export const managerUpcomingSections = [
  { slug: "department", label: "My Department", short: "MD", description: "Your department overview will appear here when it is available." },
  { slug: "team-members", label: "Team Members", short: "TM", description: "Your team directory will appear here when it is available." },
  { slug: "review-progress", label: "Review Progress", short: "RP", description: "Department-wide review progress will appear here when it is available." },
  { slug: "performance-reports", label: "Performance Reports", short: "PR", description: "Department performance reports will appear here when they are available." },
  { slug: "notifications", label: "Notifications", short: "NT", description: "Department Manager notifications will appear here when they are available." },
] as const;

const [department, members, progress, reports, notifications] = managerUpcomingSections;

function upcomingLink({ slug, label, short }: (typeof managerUpcomingSections)[number]): WorkspaceNavigationItem {
  return { label, short, href: `/manager/${slug}` };
}

export const managerNavigation: readonly WorkspaceNavigationItem[] = [
  { label: "Dashboard", href: "/manager/dashboard", short: "DB" },
  upcomingLink(department),
  upcomingLink(members),
  { label: "Performance Reviews", href: "/manager/reviews", short: "RV" },
  upcomingLink(progress),
  upcomingLink(reports),
  upcomingLink(notifications),
  { label: "Settings", href: "/settings", short: "ST" },
];
