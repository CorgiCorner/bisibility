import { renderWithBacklinksMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StoredReportHistory } from "./StoredReportHistory";

const { list, read } = vi.hoisted(() => ({ list: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/actions/research-history", () => ({
  loadReportHistoryAction: list,
  readStoredResearchReportAction: read,
}));

it("loads on open and reads the exact saved snapshot, with retry if it cannot be opened", async () => {
  const projectRef = "prj_abcdefghijklmnopqrstuvwx";
  const onOpen = vi.fn();
  const selection = { ok: true, surface: "backlinks", report: { target: "example.com" } };
  list.mockResolvedValue({
    ok: true,
    page: {
      chips: [],
      groups: [
        {
          day: "2026-11-01",
          label: "date",
          rows: [
            {
              cost: { kind: "unknown" },
              key: "snapshot_1",
              meta: { kind: "report", provider: "dataforseo", scope: "site" },
              occurredAt: "2026-11-01T12:00:00Z",
              pinned: false,
              title: "example.com",
            },
          ],
        },
      ],
      nextCursor: null,
      pinnedCount: 0,
      timeZone: "UTC",
      total: 1,
    },
  });
  read.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(selection);
  render(<StoredReportHistory onOpen={onOpen} projectRef={projectRef} surface="backlinks" />);

  expect(list).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "History" }));
  const entry = await screen.findByRole("button", { name: /example\.com/ });
  expect(screen.getByText("1 report")).toBeVisible();
  fireEvent.click(entry);
  expect(await screen.findByRole("alert")).toHaveTextContent("could not be opened");
  expect(onOpen).not.toHaveBeenCalled();

  fireEvent.click(entry);
  expect(read).toHaveBeenLastCalledWith({
    projectRef,
    snapshotId: "snapshot_1",
    surface: "backlinks",
  });
  await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith(selection));
});
