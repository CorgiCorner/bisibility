import { renderWithCompetitorsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AddCompetitorAction, SuggestedCompetitorsCard } from "./AddCompetitorAction";

vi.mock("@/components/competitors/AddCompetitorDrawer", () => ({
  AddCompetitorDrawer: ({
    onClose,
    open,
    projectId,
  }: {
    onClose: () => void;
    open: boolean;
    projectId: string;
  }) =>
    open ? (
      <div>
        <p>Drawer for {projectId}</p>
        <button onClick={onClose} type="button">
          Close competitor
        </button>
      </div>
    ) : null,
}));

describe("AddCompetitorAction", () => {
  beforeEach(() => {
    routerMock.refresh.mockReset();
  });

  it("opens and closes the add-competitor drawer", () => {
    render(<AddCompetitorAction canCreate projectId="project_1" />);
    const addButton = screen.getByRole("button", { name: "Add competitor" });
    expect(addButton).toHaveAttribute("data-size", expect.stringMatching(/^(xs|sm)$/));
    fireEvent.click(addButton);
    expect(screen.getByText("Drawer for project_1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close competitor" }));
    expect(screen.queryByText("Drawer for project_1")).not.toBeInTheDocument();
  });

  it("surfaces capacityActionClient failure without refreshing on suggested competitor add", async () => {
    const action = vi.fn().mockResolvedValue({
      ok: false,
      capacityFailure: { code: "plan_limit_reached", message: "Too many competitors" },
    });

    render(
      <SuggestedCompetitorsCard
        addCompetitorAction={action}
        projectId="project_1"
        suggestions={[{ domain: "rival.example", initials: "RI", overlap: 4 }]}
      />,
    );

    expect(screen.getByText("rival.example")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add competitor" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toBeInTheDocument();
    });
    expect(action).toHaveBeenCalledWith({ domain: "rival.example", projectId: "project_1" });
    expect(routerMock.refresh).not.toHaveBeenCalled();
  });
});
