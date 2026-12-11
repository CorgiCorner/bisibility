"use client";

import {
  ProjectOverviewCard,
  type ProjectsOverviewTab,
} from "@/components/projects/ProjectOverviewCard";
import { ProjectOverviewScheduleModal } from "@/components/projects/ProjectOverviewScheduleModal";
import {
  ProjectQuickCheckModal,
  type QuickCheckKind,
} from "@/components/projects/ProjectQuickCheckModal";
import { DomainVerificationModal } from "@/components/settings/general/DomainVerificationModal";
import type { WorkspaceProjectLimit } from "@/components/shell/WorkspaceCreateRow";
import { Button } from "@/components/ui/Button";
import { MenuSelect } from "@/components/ui/MenuSelect";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { MagnifyingGlassIcon as MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

type SortMode = "newest" | "oldest" | "name" | "keywords";

export type ProjectsOverviewClientProps = {
  canCreateProject: boolean;
  isCloud: boolean;
  projectLimit: WorkspaceProjectLimit | null;
  projects: ProjectOverviewItem[];
};

export function ProjectsOverviewClient({
  canCreateProject,
  isCloud,
  projectLimit,
  projects,
}: Readonly<ProjectsOverviewClientProps>) {
  const t = useTranslations("shell.projectsOverview");
  const [tab, setTab] = useState<ProjectsOverviewTab>("overview");
  const [sort, setSort] = useState<SortMode>("newest");
  const [search, setSearch] = useState("");
  const [quickCheck, setQuickCheck] = useState<{
    kind: QuickCheckKind;
    project: ProjectOverviewItem;
  } | null>(null);
  const [schedulingProject, setSchedulingProject] = useState<ProjectOverviewItem | null>(null);
  const [verifyingProject, setVerifyingProject] = useState<ProjectOverviewItem | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const verifyProjectId = url.searchParams.get("verifyProject");
    if (!verifyProjectId) return;
    const matched = projects.find((project) => project.publicId === verifyProjectId) ?? null;
    if (matched) setVerifyingProject(matched);
    url.searchParams.delete("verifyProject");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, [projects]);

  const visibleProjects = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const filtered = query
      ? projects.filter(
          (p) =>
            p.name.toLocaleLowerCase().includes(query) ||
            p.domain.toLocaleLowerCase().includes(query),
        )
      : projects;

    return [...filtered].sort((a, b) => {
      if (sort === "oldest") return a.createdAt.localeCompare(b.createdAt);
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "keywords") return b.tracked.total - a.tracked.total;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [projects, search, sort]);

  const limitReached = projectLimit !== null;

  return (
    <div className="mx-auto grid w-full max-w-[1200px] gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="m-0 text-xl font-semibold tracking-[-0.4px] text-fg">{t("title")}</h1>
          <span className="rounded-full border border-border bg-bg-subtle px-2 py-0.5 text-xs font-medium tabular-nums text-fg-muted">
            {projects.length}
          </span>
        </div>
        {canCreateProject ? (
          <Button
            disabled={limitReached}
            href={limitReached ? undefined : "/onboarding?new=1"}
            size="md"
            startIcon={<Plus aria-hidden size={15} weight="regular" />}
            variant="primary"
          >
            {t("newProject")}
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          aria-label={t("title")}
          className="inline-flex rounded-control border border-border bg-bg-subtle p-0.5"
          role="tablist"
        >
          {(
            [
              { id: "overview", label: t("tabs.overview") },
              { id: "rank_tracker", label: t("tabs.rankTracker") },
              { id: "search_console", label: t("tabs.searchConsole") },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                aria-selected={active}
                className={`cursor-pointer rounded-[5px] border-0 px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-bg-elev text-fg shadow-xs"
                    : "bg-transparent text-fg-muted hover:text-fg"
                }`}
                onClick={() => setTab(item.id)}
                role="tab"
                type="button"
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {projects.length >= 2 ? (
            <label className="relative flex items-center">
              <MagnifyingGlass
                aria-hidden
                className="pointer-events-none absolute left-2.5 text-fg-muted"
                size={14}
                weight="regular"
              />
              <input
                aria-label={t("searchPlaceholder")}
                className="h-8 w-44 rounded-control border border-border bg-bg-elev pl-8 pr-2.5 text-xs text-fg outline-none placeholder:text-fg-muted focus:border-border-control"
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchPlaceholder")}
                type="search"
                value={search}
              />
            </label>
          ) : null}

          <MenuSelect
            ariaLabel={t("sortLabel")}
            onChange={(next) => setSort(next as SortMode)}
            options={[
              { label: t("sort.newest"), value: "newest" },
              { label: t("sort.oldest"), value: "oldest" },
              { label: t("sort.name"), value: "name" },
              { label: t("sort.keywords"), value: "keywords" },
            ]}
            size="toolbar"
            triggerClassName="min-h-0 h-8"
            value={sort}
          />
        </div>
      </div>

      {visibleProjects.length === 0 ? (
        <div className="rounded-card border border-border bg-bg-elev px-6 py-10 text-center text-sm text-fg-muted">
          {t("noMatches")}
        </div>
      ) : (
        <div className="grid gap-3.5">
          {visibleProjects.map((project) => (
            <ProjectOverviewCard
              key={project.publicId}
              isCloud={isCloud}
              onConfigureSchedule={setSchedulingProject}
              onRunCheck={(nextProject, kind) => setQuickCheck({ kind, project: nextProject })}
              onVerifyOwnership={setVerifyingProject}
              project={project}
              tab={tab}
            />
          ))}
        </div>
      )}
      <ProjectQuickCheckModal
        kind={quickCheck?.kind ?? null}
        onClose={() => setQuickCheck(null)}
        project={quickCheck?.project ?? null}
      />
      <ProjectOverviewScheduleModal
        onClose={() => setSchedulingProject(null)}
        project={schedulingProject}
      />
      <DomainVerificationModal
        domain={verifyingProject?.domain}
        onClose={() => setVerifyingProject(null)}
        open={verifyingProject !== null}
        projectId={verifyingProject?.publicId ?? null}
        projectName={verifyingProject?.name}
        returnPath={
          verifyingProject
            ? `/app/projects?verifyProject=${encodeURIComponent(verifyingProject.publicId)}`
            : "/app/projects"
        }
      />
    </div>
  );
}
