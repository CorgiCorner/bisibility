"use client";

import { useAgentWorkspaceAccess } from "@/components/agent-reports/AgentWorkspaceAccessProvider";
import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

const fields = ["business", "audience", "products", "goals", "agentRules"] as const;

export function ProjectContextLayout({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations("agentWorkspace");
  return (
    <Card size="lg">
      <SectionTitle>{t("contextTitle")}</SectionTitle>
      <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">{t("contextDescription")}</p>
      <div className="mt-5">{children}</div>
    </Card>
  );
}

export function ProjectContextFields({
  children,
  decorative = false,
}: Readonly<{ children: (field: (typeof fields)[number]) => ReactNode; decorative?: boolean }>) {
  const t = useTranslations("agentWorkspace");
  return fields.map((field) => (
    <div className="grid gap-2" key={field}>
      {decorative ? (
        <span className="text-[13px] font-semibold">{t(field)}</span>
      ) : (
        <label className="text-[13px] font-semibold" htmlFor={`context-${field}`}>
          {t(field)}
        </label>
      )}
      <p className="text-[12px] text-fg-muted" id={`context-${field}-hint`}>
        {t(`${field}Hint`)}
      </p>
      {children(field)}
    </div>
  ));
}

export function ProjectContextFooter({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">{children}</div>
  );
}

export function ProjectContextLoading() {
  const t = useTranslations("agentWorkspace");
  const { canEdit } = useAgentWorkspaceAccess();
  return (
    <div aria-hidden>
      <ProjectContextLayout>
        <div className="grid gap-5">
          <ProjectContextFields decorative>
            {(field) => (
              <div
                className="min-h-[122px] w-full rounded-control border border-border bg-bg-elev p-3"
                data-project-context-field={field}
              >
                <span className="block h-3.5 w-2/3 rounded-control bg-bg-sunken motion-safe:animate-pulse" />
                <span className="mt-2 block h-3 w-1/2 rounded-control bg-bg-sunken motion-safe:animate-pulse" />
              </div>
            )}
          </ProjectContextFields>
          <ProjectContextFooter>
            {canEdit ? (
              <span className="inline-block h-11 w-24 rounded-control bg-bg-sunken motion-safe:animate-pulse sm:h-10" />
            ) : (
              <p className="text-[13px] text-fg-muted">{t("readOnly")}</p>
            )}
          </ProjectContextFooter>
        </div>
      </ProjectContextLayout>
    </div>
  );
}
