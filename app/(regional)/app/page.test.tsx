import { redirect } from "@/tests/next-navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listWorkspaces: vi.fn(),
  entry: vi.fn(async (): Promise<string | null> => null),
}));

vi.mock("@/lib/app-extensions", () => ({
  appExtensions: { entryPathWithoutProjects: mocks.entry },
}));
vi.mock("@/lib/challenge-report/feature", () => ({
  projectSeoChallengeEnabled: vi.fn(async () => true),
}));
vi.mock("@/lib/queries/workspaces", () => ({
  listWorkspaces: mocks.listWorkspaces,
}));

import AppEntryPage from "./page";

describe("app entry page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redirect.mockImplementation((href: string) => {
      throw new Error(`NEXT_REDIRECT:${href}`);
    });
  });

  it("sends an account with no projects to onboarding", async () => {
    mocks.listWorkspaces.mockResolvedValue([]);

    await expect(AppEntryPage()).rejects.toThrow("NEXT_REDIRECT:/onboarding");

    expect(redirect).toHaveBeenCalledWith("/onboarding");
  });

  it("honors a deployment entry path only without projects", async () => {
    mocks.listWorkspaces.mockResolvedValue([]);
    mocks.entry.mockResolvedValueOnce("/app/alternate");
    await expect(AppEntryPage()).rejects.toThrow("NEXT_REDIRECT:/app/alternate");
    expect(mocks.entry).toHaveBeenCalledOnce();
  });

  it("opens /app/projects by default when there is at least one project", async () => {
    mocks.listWorkspaces.mockResolvedValue([
      { onboardingCompletedAt: null, publicId: "prj_single" },
    ]);

    await expect(AppEntryPage()).rejects.toThrow("NEXT_REDIRECT:/app/projects");

    expect(redirect).toHaveBeenCalledWith("/app/projects");
    expect(mocks.entry).not.toHaveBeenCalled();
  });

  it("opens /app/projects even when multiple projects or a default project exist", async () => {
    mocks.listWorkspaces.mockResolvedValue([
      {
        isDefault: false,
        onboardingCompletedAt: new Date("2026-08-01T07:30:00.000Z"),
        publicId: "prj_oldest",
      },
      {
        isDefault: true,
        onboardingCompletedAt: new Date("2026-08-02T07:30:00.000Z"),
        publicId: "prj_default",
      },
    ]);

    await expect(AppEntryPage()).rejects.toThrow("NEXT_REDIRECT:/app/projects");

    expect(redirect).toHaveBeenCalledWith("/app/projects");
    expect(mocks.entry).not.toHaveBeenCalled();
  });

  it("routes challenge entry to the default project pages view when present", async () => {
    mocks.listWorkspaces.mockResolvedValue([
      {
        isDefault: true,
        onboardingCompletedAt: new Date("2026-08-01T07:30:00.000Z"),
        publicId: "prj_default",
        role: "owner",
        writeMode: "active",
      },
    ]);

    await expect(
      AppEntryPage({ searchParams: Promise.resolve({ challenge: "1" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/app/prj_default/pages#seo-challenge");
  });

  it("routes challenge entry with no projects to 1-step onboarding", async () => {
    mocks.listWorkspaces.mockResolvedValue([]);

    await expect(
      AppEntryPage({ searchParams: Promise.resolve({ challenge: "1" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/onboarding?new=1&challenge=1");
  });
});
