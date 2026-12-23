import type { AppLocale } from "@/i18n/config";
import type {
  CreateOnboardingProjectResult,
  UpdateOnboardingProjectResult,
} from "@/lib/onboarding/project-update-result";
import type { ReactNode } from "react";

/** What the plain onboarding form hands to a deployment that opens with a result instead. */
export type FirstResultOnboardingInput = Readonly<{
  actorId: string | null;
  backLink?: { href: string; label: string };
  createProjectAction: (input: {
    deferCompletion?: boolean;
    timezone?: string;
    website: string;
  }) => Promise<CreateOnboardingProjectResult>;
  dataResidencyMessage: string;
  initialWebsite?: string;
  locale: AppLocale;
  /** The menu with other ways to start, the same as on the plain form. */
  options: ReactNode;
  /** The project a person was looking at before a reload. */
  resultProjectRef?: string;
  saveMarketsAction: (input: { marketKeys: string[]; projectId: string }) => Promise<unknown>;
  updateProjectAction: (input: {
    projectId: string;
    website: string;
  }) => Promise<UpdateOnboardingProjectResult>;
}>;
