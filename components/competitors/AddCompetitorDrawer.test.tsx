import { renderWithCompetitorsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { deferred } from "@/tests/deferred";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AddCompetitorDrawer } from "./AddCompetitorDrawer";

const mocks = vi.hoisted(() => ({
  addManagedCompetitor: vi.fn(),
}));

vi.mock("@/lib/actions/competitors", () => ({
  addManagedCompetitor: mocks.addManagedCompetitor,
}));
vi.mock("@/components/ui/Button", () => ({
  Button: ({
    children,
    loading,
    loadingLabel,
    startIcon,
    variant: _variant,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement> & {
    loading?: boolean;
    loadingLabel?: string;
    startIcon?: ReactNode;
    variant?: string;
  }) => (
    <button {...props} disabled={loading || props.disabled}>
      {loading && loadingLabel ? loadingLabel : children}
      {!loading ? startIcon : null}
    </button>
  ),
}));
vi.mock("@/components/ui/Sheet", () => ({
  Sheet: ({
    children,
    footer,
    open,
  }: {
    children: ReactNode;
    footer?: ReactNode;
    open: boolean;
  }) =>
    open ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null,
}));

describe("AddCompetitorDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses neutral examples for competitor fields", () => {
    render(
      <AddCompetitorDrawer
        canCreate
        onClose={vi.fn()}
        open
        projectId="project_1"
        suggestions={[]}
      />,
    );

    expect(screen.getByPlaceholderText("competitor.example")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Example competitor")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/rankzly/i)).not.toBeInTheDocument();
  });

  it("shows pending feedback until the competitor is saved", async () => {
    const pending = deferred<{ domain: string; id: string; label: string }>();
    const onClose = vi.fn();
    mocks.addManagedCompetitor.mockReturnValue(pending.promise);
    render(
      <AddCompetitorDrawer
        canCreate
        onClose={onClose}
        open
        projectId="project_1"
        suggestions={[]}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("competitor.example"), {
      target: { value: "example.net" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add competitor" }));

    await waitFor(() => expect(mocks.addManagedCompetitor).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Adding..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    pending.resolve({ domain: "example.net", id: "competitor_1", label: "example" });

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(routerMock.refresh).toHaveBeenCalledOnce();
  });

  it("parses space-separated bulk input, skips self-domain, and prunes succeeded entries on partial failure", async () => {
    mocks.addManagedCompetitor
      .mockResolvedValueOnce({ domain: "alpha.example", id: "cmp_1", label: "alpha" })
      .mockRejectedValueOnce(new Error("Plan limit reached."));

    render(
      <AddCompetitorDrawer
        canCreate
        onClose={vi.fn()}
        open
        projectDomain="www.acme.com"
        projectId="project_1"
        suggestions={[]}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Bulk paste" }));
    const textarea = screen.getByRole("textbox", { name: "Competitor domains" });
    fireEvent.change(textarea, {
      target: { value: "alpha.example acme.com, beta.example; gamma.example" },
    });

    expect(screen.getByText(/3 ready · 1 skipped/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add 3 competitors/i }));

    await waitFor(() => expect(mocks.addManagedCompetitor).toHaveBeenCalledTimes(2));
    expect(mocks.addManagedCompetitor).toHaveBeenNthCalledWith(1, {
      domain: "alpha.example",
      projectId: "project_1",
    });
    expect(mocks.addManagedCompetitor).toHaveBeenNthCalledWith(2, {
      domain: "beta.example",
      projectId: "project_1",
    });
    expect(routerMock.refresh).toHaveBeenCalledTimes(1);
    expect(textarea).toHaveValue("beta.example\ngamma.example");
    expect(screen.getByText("Competitor could not be added.")).toBeInTheDocument();
  });
});
