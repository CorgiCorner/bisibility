import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import sharedEn from "@/messages/core/en/shared.json";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectsOverviewLoading } from "./ProjectsOverviewLoading";

describe("ProjectsOverviewLoading", () => {
  it("matches the max-w-1200 container, breakpoints, min-h-118 metrics, and favicon/action sizes", () => {
    const { container, getByRole } = render(
      <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
        <ProjectsOverviewLoading />
      </FeatureMessagesProvider>,
    );

    expect(getByRole("status").textContent).toBeTruthy();

    const busy = container.querySelector("[aria-busy='true']");
    expect(busy).not.toBeNull();
    expect(busy?.getAttribute("aria-hidden")).toBeNull();
    expect(busy?.className).toContain("max-w-[1200px]");

    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(container.querySelector("[data-projects-loading-cards]")?.className).toContain(
      "gap-3.5",
    );
    expect(container.querySelectorAll("article")).toHaveLength(3);
    expect(container.querySelectorAll("article .size-7.shrink-0")).toHaveLength(3);
    expect(
      container.querySelectorAll(".grid-cols-2.sm\\:grid-cols-3.lg\\:grid-cols-6"),
    ).toHaveLength(3);
    expect(container.querySelectorAll(".min-h-\\[118px\\]")).toHaveLength(18);
    expect(container.querySelectorAll("button, a, input, select")).toHaveLength(0);
  });
});
