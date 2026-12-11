// @vitest-environment jsdom
import { FirstCheckOfferProvider } from "@/components/onboarding/first-check-offer-context";
import { renderWithOnboardingMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuickCreateProjectCard } from "./QuickCreateProjectCard";

describe("QuickCreateProjectCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a project in 1 step and routes first project to getting-started", async () => {
    const createProjectAction = vi.fn(async () => ({
      ok: true as const,
      project: {
        domain: "example.com",
        id: "prj_new_1",
        name: "Example",
        publicId: "prj_new_1",
        trackingScope: "domain",
      },
    }));

    render(
      <FirstCheckOfferProvider active maxKeywords={25} slot={null}>
        <QuickCreateProjectCard
          createProjectAction={createProjectAction}
          dataResidencyMessage=""
          deriveWebsiteAction={vi.fn(async () => ({ domain: "example.com", name: "Example" }))}
          existingProjectCount={0}
        />
      </FirstCheckOfferProvider>,
    );

    expect(screen.getByTestId("quick-create-free-check-note")).toBeInTheDocument();
    expect(screen.queryByTestId("step1-free-check-hint")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Your website"), {
      target: { value: "https://example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));

    await waitFor(() => expect(createProjectAction).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(routerMock.push).toHaveBeenCalledWith("/app/prj_new_1/getting-started"),
    );
  });

  it("routes subsequent projects to /app/projects and challenge runs to pages", async () => {
    const createProjectAction = vi.fn(async () => ({
      ok: true as const,
      project: {
        domain: "second.com",
        id: "prj_new_2",
        name: "Second",
        publicId: "prj_new_2",
        trackingScope: "domain",
      },
    }));

    const { rerender } = render(
      <QuickCreateProjectCard
        createProjectAction={createProjectAction}
        dataResidencyMessage=""
        deriveWebsiteAction={vi.fn(async () => ({ domain: "second.com", name: "Second" }))}
        existingProjectCount={1}
      />,
    );

    fireEvent.change(screen.getByLabelText("Your website"), {
      target: { value: "https://second.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/app/projects"));

    vi.clearAllMocks();
    rerender(
      <QuickCreateProjectCard
        challenge
        createProjectAction={createProjectAction}
        dataResidencyMessage=""
        deriveWebsiteAction={vi.fn(async () => ({ domain: "second.com", name: "Second" }))}
        existingProjectCount={1}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    await waitFor(() =>
      expect(routerMock.push).toHaveBeenCalledWith("/app/prj_new_2/pages#seo-challenge"),
    );
  });
});
