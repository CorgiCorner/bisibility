import { WorkspaceShell } from "@/app/(regional)/app/(workspace)/workspace-shell";
import { resolveProjectAccess } from "@/lib/queries/_auth";
import { listWorkspaces } from "@/lib/queries/workspaces";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

type ProjectsLayoutProps = {
  children: ReactNode;
};

export default async function ProjectsLayout({ children }: Readonly<ProjectsLayoutProps>) {
  const workspaces = await listWorkspaces();
  const primary = workspaces.find((workspace) => workspace.isDefault) ?? workspaces[0];
  if (!primary) {
    redirect("/onboarding");
  }
  const access = await resolveProjectAccess(primary.publicId);

  return (
    <WorkspaceShell
      activeProjectId={access.projectId}
      allProjects
      projectRef={primary.publicId}
      showOperationsTray={false}
    >
      {children}
    </WorkspaceShell>
  );
}
