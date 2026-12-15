import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { dataTableLayoutKey } from "@/components/ui/data-table/data-table-layout-store";
import en from "@/messages/core/en/project-site-audit.json";
import sharedEn from "@/messages/core/en/shared.json";
import { stubResizeObserver } from "@/tests/observers";
import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteAuditPageLoading, SiteAuditResultsLoading } from "./SiteAuditLoading";

describe("SiteAuditLoading", () => {
  it("renders SiteAuditPageLoading without interactive controls or nav landmarks", () => {
    const { container, getByRole } = render(
      <FeatureMessagesProvider locale="en" messages={{ ...sharedEn, ...en }} timeZone="UTC">
        <SiteAuditPageLoading />
      </FeatureMessagesProvider>,
    );

    expect(getByRole("status").textContent).toBeTruthy();
    expect(container.querySelectorAll("a, button, input, select, nav, [tabindex]")).toHaveLength(0);
  });

  it("renders SiteAuditResultsLoading report variant with meta bar, health strip, and issues card", () => {
    const { container, getByRole } = render(
      <FeatureMessagesProvider locale="en" messages={{ ...sharedEn, ...en }} timeZone="UTC">
        <SiteAuditResultsLoading label="Loading audit results" />
      </FeatureMessagesProvider>,
    );

    expect(getByRole("status").closest('[aria-busy="true"]')).toBeNull();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(container.querySelector("[data-site-audit-loading-meta]")).not.toBeNull();
    expect(container.querySelector("[data-site-audit-loading-health]")).not.toBeNull();
    expect(container.querySelector("[data-site-audit-loading-issues]")).not.toBeNull();
    expect(container.querySelectorAll("a, button, input, select, nav, [tabindex]")).toHaveLength(0);
  });

  it("renders SiteAuditResultsLoading pages variant with toolbar and comfortable table without focusable controls", () => {
    const { container, getByRole } = render(
      <FeatureMessagesProvider locale="en" messages={{ ...sharedEn, ...en }} timeZone="UTC">
        <SiteAuditResultsLoading label="Loading audit pages" variant="pages" />
      </FeatureMessagesProvider>,
    );

    expect(getByRole("status").closest('[aria-busy="true"]')).toBeNull();
    expect(container.querySelector("[data-site-audit-pages-toolbar]")).not.toBeNull();
    expect(container.querySelector('[data-density="comfortable"]')).not.toBeNull();
    const scroll = container.querySelector("[data-skeleton-scroll]") as HTMLElement | null;
    expect(scroll).not.toBeNull();
    expect((scroll?.firstElementChild as HTMLElement | null)?.style.minWidth).toBe("892px");
    const headerCells = container.querySelectorAll(".bg-table-header-bg > div");
    expect(headerCells[0]?.className).toContain("pl-4 pr-3");
    expect(headerCells[4]?.className).toContain("pl-3 pr-4");
    expect((headerCells[0] as HTMLElement).style.flexBasis).toBe("184px");
    expect((headerCells[0] as HTMLElement).style.flexGrow).toBe("4");
    expect((headerCells[0] as HTMLElement).style.flexShrink).toBe("0");
    expect((headerCells[1] as HTMLElement).style.flexBasis).toBe("84px");
    expect((headerCells[1] as HTMLElement).style.maxWidth).toBe("84px");
    expect((headerCells[4] as HTMLElement).style.flexBasis).toBe("352px");
    expect((headerCells[4] as HTMLElement).style.flexGrow).toBe("1");
    expect(container.querySelectorAll("a, button, input, select, nav, [tabindex]")).toHaveLength(0);
  });

  it("distributes SiteAuditResultsLoading pages columns in 4px increments once container width is measured", () => {
    const observers = stubResizeObserver();
    const { container } = render(
      <FeatureMessagesProvider locale="en" messages={{ ...sharedEn, ...en }} timeZone="UTC">
        <SiteAuditResultsLoading label="Loading audit pages" variant="pages" />
      </FeatureMessagesProvider>,
    );

    const scroll = container.querySelector("[data-skeleton-scroll]") as HTMLElement;
    Object.defineProperty(scroll, "clientWidth", { configurable: true, value: 1024 });
    act(() => {
      for (const entry of observers) entry.trigger([] as ResizeObserverEntry[]);
    });

    expect((scroll.firstElementChild as HTMLElement).style.minWidth).toBe("1024px");
    const headerCells = container.querySelectorAll(".bg-table-header-bg > div");
    expect((headerCells[0] as HTMLElement).style.flexBasis).toBe("292px");
    expect((headerCells[4] as HTMLElement).style.flexBasis).toBe("376px");
  });

  it("applies persisted data-table column sizing to SiteAuditResultsLoading pages", () => {
    const observers = stubResizeObserver();
    const storageKey = dataTableLayoutKey("site-audit-results");
    const serialized = JSON.stringify({ columnSizing: { status: 160 }, columnVisibility: {} });
    const { container, unmount } = render(
      <FeatureMessagesProvider locale="en" messages={{ ...sharedEn, ...en }} timeZone="UTC">
        <SiteAuditResultsLoading label="Loading audit pages" variant="pages" />
      </FeatureMessagesProvider>,
    );
    localStorage.setItem(storageKey, serialized);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: storageKey, newValue: serialized }));
    });

    const scroll = container.querySelector("[data-skeleton-scroll]") as HTMLElement;
    Object.defineProperty(scroll, "clientWidth", { configurable: true, value: 1024 });
    act(() => {
      for (const entry of observers) entry.trigger([] as ResizeObserverEntry[]);
    });

    const headerCells = container.querySelectorAll(".bg-table-header-bg > div");
    expect((headerCells[0] as HTMLElement).style.flexBasis).toBe("232px");
    expect((headerCells[1] as HTMLElement).style.flexBasis).toBe("160px");
    localStorage.removeItem(storageKey);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: storageKey, newValue: null }));
    });
    unmount();
  });
});
