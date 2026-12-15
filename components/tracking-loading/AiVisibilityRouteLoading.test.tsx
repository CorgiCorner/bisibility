import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import sharedEn from "@/messages/core/en/shared.json";
import { render as rtlRender } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { AiVisibilityRouteLoading } from "./AiVisibilityRouteLoading";
import {
  aiVisibilityBlocks,
  aiVisibilityLayoutClassName,
  aiVisibilityRunsBlocks,
} from "./ai-visibility-layout";

function render(ui: ReactElement) {
  return rtlRender(
    <FeatureMessagesProvider locale="en" messages={sharedEn} timeZone="UTC">
      {ui}
    </FeatureMessagesProvider>,
  );
}

const tabs = ["overview", "prompts", "research", "sources", "engines"] as const;

describe("AI Visibility route loading", () => {
  it.each(tabs)("mirrors the %s block list", (tab) => {
    const { container, getByRole } = render(<AiVisibilityRouteLoading tab={tab} />);
    expect(getByRole("status").closest("[aria-busy='true']")).toBeNull();
    const root = container.querySelector("[data-visibility-tab]");
    expect(root).toHaveAttribute("data-visibility-blocks", aiVisibilityBlocks[tab].join(" "));
    expect(root).toHaveAttribute("data-visibility-tab", tab);
    expect(root).toHaveClass(...aiVisibilityLayoutClassName[tab].split(" "));
    expect(
      [...container.querySelectorAll("[data-visibility-section]")].map((node) =>
        node.getAttribute("data-visibility-section"),
      ),
    ).toEqual([...aiVisibilityBlocks[tab]]);
    expect(container.querySelector("[data-provider-locked]")).toBeNull();
  });

  it("mirrors run history controls without a placeholder chart", () => {
    const { container } = render(<AiVisibilityRouteLoading tab="prompts" view="runs" />);
    expect(container.querySelector("[data-visibility-blocks]")).toHaveAttribute(
      "data-visibility-blocks",
      aiVisibilityRunsBlocks.join(" "),
    );
    expect(container.querySelector("[data-visibility-view]")).toHaveAttribute(
      "data-visibility-view",
      "runs",
    );
    const history = container.querySelector('[data-visibility-section="history"]');
    expect(history?.querySelectorAll(".h-8\\.5.w-48")).toHaveLength(2);
    expect(history?.querySelectorAll(".h-8\\.5.w-24")).toHaveLength(3);
    expect(history?.querySelector(".mt-3.h-3")).not.toBeNull();
    expect(history?.querySelector(".h-40")).toBeNull();
  });

  it("renders Sources without header actions and with unbordered filters", () => {
    const { container } = render(<AiVisibilityRouteLoading tab="sources" />);
    expect(container.querySelector("[data-visibility-header-actions]")).toBeNull();
    const filters = container.querySelector('[data-visibility-section="filters"]');
    expect(filters?.className).not.toContain("border-border");
  });

  it("uses 4 columns on Engines with section rows and includes overview headers + brands/engines/spellings tables", () => {
    const engines = render(<AiVisibilityRouteLoading tab="engines" />);
    expect(
      engines.container.querySelector('[data-visibility-section="table"] [data-engines-heading]'),
    ).not.toBeNull();
    expect(engines.container.querySelectorAll("[data-engines-section-row]")).toHaveLength(2);
    expect(engines.container.querySelectorAll("[data-engines-item-row]")).toHaveLength(7);
    expect(
      engines.container.querySelectorAll(
        '[data-visibility-section="table"] .bg-table-header-bg .bg-border',
      ),
    ).toHaveLength(4);
    engines.unmount();

    const overview = render(<AiVisibilityRouteLoading tab="overview" />);
    expect(
      overview.container.querySelector('[data-visibility-section="filters"]')?.className,
    ).not.toContain("border-border");
    expect(
      overview.container.querySelectorAll('[data-overview-header="brands"] .h-8\\.5'),
    ).toHaveLength(2);
    expect(
      overview.container.querySelectorAll('[data-overview-header="engines"] .h-8\\.5'),
    ).toHaveLength(1);
    expect(overview.container.querySelector('[data-overview-header="spellings"]')).not.toBeNull();
    expect(
      overview.container.querySelector('[data-visibility-section="brands"]')?.className,
    ).not.toContain("border-border");
    expect(
      overview.container.querySelector('[data-visibility-section="engines"]')?.className,
    ).not.toContain("border-border");
    expect(
      overview.container.querySelector('[data-visibility-section="spellings"]')?.className,
    ).not.toContain("border-border");
    expect(
      overview.container.querySelectorAll(
        '[data-visibility-section="brands"] .bg-table-header-bg .bg-border',
      ),
    ).toHaveLength(6);
    expect(
      overview.container.querySelectorAll(
        '[data-visibility-section="engines"] .bg-table-header-bg .bg-border',
      ),
    ).toHaveLength(4);
    expect(
      overview.container.querySelectorAll(
        '[data-visibility-section="spellings"] .bg-table-header-bg .bg-border',
      ),
    ).toHaveLength(4);
    const statTiles = overview.container.querySelectorAll("[data-stat-tile-skeleton]");
    expect(statTiles).toHaveLength(4);
    for (const tile of statTiles) {
      expect(tile.className).toContain("px-4");
      expect(tile.className).toContain("pb-4");
      expect(tile.className).toContain("pt-3.5");
      expect(tile.children).toHaveLength(3);
    }
    const overviewOrder = [...overview.container.querySelectorAll("[data-visibility-section]")].map(
      (node) => node.getAttribute("data-visibility-section"),
    );
    expect(overviewOrder.indexOf("searchConsole")).toBe(overviewOrder.indexOf("stats") + 1);
    const scCard = overview.container.querySelector('[data-visibility-section="searchConsole"]');
    expect(scCard?.className).toContain("p-3");
    expect(scCard?.querySelector(".min-w-0.space-y-1")?.children).toHaveLength(3);
    expect(scCard?.querySelectorAll(".grid .space-y-1")).toHaveLength(0);
    expect(overview.container.querySelector(".overflow-x-auto")?.closest("[inert]")).not.toBeNull();
    overview.unmount();

    const sources = render(<AiVisibilityRouteLoading tab="sources" />);
    const sourceTiles = sources.container.querySelectorAll(
      '[data-visibility-section="tiles"] [data-stat-tile-skeleton]',
    );
    expect(sourceTiles).toHaveLength(3);
    for (const tile of sourceTiles) {
      expect(tile.className).toContain("px-4");
      expect(tile.className).toContain("pb-4");
      expect(tile.className).toContain("pt-3.5");
    }
    sources.unmount();
  });
});
