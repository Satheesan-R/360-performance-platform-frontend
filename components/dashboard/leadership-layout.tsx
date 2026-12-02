import type { ReactNode } from "react";
import WorkspaceShell, { type WorkspaceNavigationItem } from "@/components/layout/workspace-shell";
import { leadershipWorkspaces, type LeadershipRole } from "./leadership-workspaces";
import { managerNavigation } from "./manager-navigation";

export default function LeadershipLayout({ children, role }: { children: ReactNode; role: LeadershipRole }) {
  const workspace = leadershipWorkspaces[role];
  const navigation: WorkspaceNavigationItem[] = [
    { label: "Dashboard", href: `${workspace.base}/dashboard`, short: "DB" },
    ...Object.entries(workspace.areas).map(([slug, area]) => ({
      label: area.title,
      href: `${workspace.base}/${slug}`,
      short: area.short,
      comingSoon: "comingSoon" in area && area.comingSoon,
    })),
  ];

  return (
    <WorkspaceShell
      role={role}
      title={`${workspace.title} workspace`}
      description={role === "department_manager" ? "Department performance and development" : "Technical performance and coaching"}
      initials={workspace.initials}
      navigation={role === "department_manager" ? managerNavigation : navigation}
      brand={role === "department_manager" ? "360 Performance Platform" : undefined}
    >
      {children}
    </WorkspaceShell>
  );
}
