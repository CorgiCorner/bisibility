import { SearchInsightsPropertyPicker } from "@/components/search-insights/SearchInsightsPropertyPicker";
import { ToastProvider } from "@/components/ui/Toast";
import { renderWithSearchInsightsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { routerMock, setNavigationState } from "@/tests/next-navigation";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const pathname = "/app/prj_1/search-console";
const active = {
  displayName: "example.com",
  kind: "domain" as const,
  kindLabel: "domain",
  value: "sc-domain:example.com",
};
const archived = {
  ...active,
  displayName: "archive.example.com",
  lastSyncedDate: "2026-07-08",
  value: "sc-domain:archive.example.com",
};
const next = { ...active, displayName: "blog.example.com", value: "sc-domain:blog.example.com" };

function renderPicker(viewedProperty = active) {
  setNavigationState({
    pathname,
    searchParams: {
      period: "90",
      property: viewedProperty.value,
      surface: "discover",
      tab: "ai-search",
    },
  });
  const selectPropertyAction = vi.fn().mockResolvedValue({ property: next.value, status: "saved" });
  render(
    <ToastProvider>
      <SearchInsightsPropertyPicker
        connection={{ property: active, status: "connected" }}
        loadPropertiesAction={vi.fn().mockResolvedValue({
          archived: [archived],
          properties: [{ ...next, permissionLevel: "siteOwner" }],
        })}
        projectDomain="example.com"
        projectId="prj_1"
        selectPropertyAction={selectPropertyAction}
        viewedProperty={viewedProperty}
      />
    </ToastProvider>,
  );
  return selectPropertyAction;
}

describe("AI Search property navigation", () => {
  it("opens archived data in the same AI Search view without changing the connection", async () => {
    const selectPropertyAction = renderPicker();
    await userEvent.click(screen.getByRole("button", { name: "Search Console property" }));
    await userEvent.click(await screen.findByRole("option", { name: /archive\.example\.com/ }));
    expect(routerMock.push).toHaveBeenCalledWith(
      `${pathname}?property=sc-domain%3Aarchive.example.com&period=90&tab=ai-search&surface=discover`,
    );
    expect(selectPropertyAction).not.toHaveBeenCalled();
  });

  it("opens the newly active property on the AI tab after switching from a pinned URL", async () => {
    const selectPropertyAction = renderPicker(archived);
    await userEvent.click(screen.getByRole("button", { name: "Search Console property" }));
    await userEvent.click(await screen.findByRole("option", { name: /blog\.example\.com/ }));
    await userEvent.click(screen.getByRole("button", { name: "Switch property" }));
    await waitFor(() => {
      expect(routerMock.replace).toHaveBeenCalledWith(
        `${pathname}?property=sc-domain%3Ablog.example.com&period=90&tab=ai-search&surface=discover`,
      );
    });
    expect(selectPropertyAction).toHaveBeenCalledWith({ projectId: "prj_1", property: next.value });
  });
});
