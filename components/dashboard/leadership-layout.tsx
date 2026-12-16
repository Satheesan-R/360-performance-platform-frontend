import type { ReactNode } from "react";
import WorkspaceShell from "@/components/layout/workspace-shell";
import { leadershipWorkspaces, type LeadershipRole } from "./leadership-workspaces";
import { managerNavigation } from "./manager-navigation";
import { techLeadNavigation } from "./tech-lead-navigation";

export default function LeadershipLayout({ children, role }: { children: ReactNode; role: LeadershipRole }) {
  const workspace = leadershipWorkspaces[role];

  return (
    <WorkspaceShell
      role={role}
      title={`${workspace.title} workspace`}
      description={role === "department_manager" ? "Department performance and development" : "Technical performance and coaching"}
      initials={workspace.initials}
      navigation={role === "department_manager" ? managerNavigation : techLeadNavigation}
      brand={role === "department_manager" ? "360 Performance Platform" : undefined}
    >
      {children}
    </WorkspaceShell>
  );
}
