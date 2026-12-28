import { appExtensions } from "@/lib/app-extensions";
import { canProjectAction } from "@/lib/auth/capabilities";
import { projectSeoChallengeEnabled } from "@/lib/challenge-report/feature";
import { isProjectReadOnly } from "@/lib/deployment/project-write-mode";
import { listWorkspaces } from "@/lib/queries/workspaces";
import { appPath } from "@/lib/routing/app-path";
import { redirect } from "next/navigation";

export default async function AppEntryPage({
  searchParams,
}: Readonly<{ searchParams?: Promise<{ challenge?: string }> }> = {}) {
  const workspaces = await listWorkspaces();
  if ((await searchParams)?.challenge === "1" && (await projectSeoChallengeEnabled())) {
    const eligible = workspaces.filter(
      (workspace) =>
        canProjectAction(workspace.role, "create", "project") &&
        !isProjectReadOnly(workspace.writeMode),
    );
    const target = eligible.find((workspace) => workspace.isDefault) ?? eligible[0];
    if (target) redirect(`${appPath(target.publicId, "pages")}#seo-challenge`);
    redirect("/onboarding?new=1&challenge=1");
  }
  if (workspaces.length === 0) {
    redirect((await appExtensions.entryPathWithoutProjects()) ?? "/onboarding");
  }
  redirect("/app/projects");
}
