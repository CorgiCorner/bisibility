import ProjectContextRouteLayout from "@/app/(regional)/app/(workspace)/[project]/context/layout";
import ProjectContextPage from "@/app/(regional)/app/(workspace)/[project]/context/page";
import { AgentWorkspaceLoading } from "@/components/agent-reports/AgentWorkspaceLoading";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { PageContent } from "@/components/shell/PageContent";
import { emptyProjectContext } from "@/lib/project-context/model";
import messages from "@/messages/core/en/agent-workspace.json";
import challenge from "@/messages/core/en/challenge-report.json";
import settings from "@/messages/core/en/project-settings-shell.json";
import shared from "@/messages/core/en/shared.json";
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import AgentReportLoading from "./[reportId]/loading";
import AgentReportsRouteLayout from "./layout";
import AgentReportsPage from "./page";

const mocks = vi.hoisted(() => ({ reports: vi.fn(), context: vi.fn(), permissions: vi.fn() }));
const project = "prj_abcdefghijklmnopqrstuvwx";
const params = Promise.resolve({ project });
vi.mock("@/lib/queries/_auth", () => ({
  resolveProjectAccess: async () => ({ publicId: "prj_abcdefghijklmnopqrstuvwx" }),
}));
vi.mock("@/lib/queries/agent-workspace", () => ({
  getAgentWorkspacePermissions: mocks.permissions,
  getAgentReportsPage: mocks.reports,
  getProjectContextPage: mocks.context,
}));
vi.mock("@/lib/actions/agent-workspace", () => ({
  saveManualAgentReportAction: vi.fn(),
  saveProjectContextAction: vi.fn(),
}));
vi.mock("@/lib/actions/challenge-report", () => ({
  createChallengeReportAction: vi.fn(),
  previewChallengeReportAction: vi.fn(),
}));
vi.mock("@/i18n/document-locale.server", () => ({
  resolveRegionalDocumentLocale: async () => ({ locale: "en", timeZone: "UTC" }),
}));
vi.mock("@/i18n/catalog-loader.server", () => ({
  loadCoreMessages: async () => ({ ...shared, ...messages, ...settings, ...challenge }),
}));

beforeEach(() => {
  mocks.permissions.mockResolvedValue({ canCreate: true, canEdit: true });
  mocks.reports.mockResolvedValue({
    canCreate: true,
    challenge: { defaultStart: "2026-01-01", domain: "example.com" },
    reports: [],
  });
  mocks.context.mockResolvedValue({ context: emptyProjectContext, canEdit: true });
});

it.each(["empty", "populated", "loading"])(
  "uses the canonical list-page container for %s reports",
  async (state) => {
    if (state === "populated")
      mocks.reports.mockResolvedValue({
        canCreate: true,
        challenge: { defaultStart: "2026-01-01", domain: "example.com" },
        reports: [
          {
            id: "agr_abcdefghijklmnopqrstuvwx",
            kind: "manual_analysis",
            title: "Content opportunities",
            createdAt: "2026-10-02T12:00:00.000Z",
          },
        ],
      });
    const reference = render(<PageContent variant="section" />).container.firstElementChild
      ?.className;
    if (!reference) throw new Error("List-page container is missing");
    const view = render(
      state === "loading" ? await AgentWorkspaceLoading({}) : await AgentReportsPage({ params }),
    );
    const root = view.container.firstElementChild;
    for (const className of reference.split(" ")) expect(root).toHaveClass(className);
    if (state === "loading") {
      expect(
        view.container.querySelector('[role="status"]')?.closest('[aria-busy="true"]'),
      ).toBeNull();
      const busy = view.container.querySelector('[aria-busy="true"]');
      expect(busy).toHaveClass("gap-4");
      expect(busy).not.toHaveClass("p-4", "m-4", "max-w-[1040px]", "mx-auto");
    } else {
      expect(root).toHaveClass("gap-4");
      expect(root).not.toHaveClass("p-4", "m-4", "max-w-[1040px]", "mx-auto");
    }
  },
);

it("preserves the Reports read-only affordance", async () => {
  mocks.reports.mockResolvedValue({ reports: [], canCreate: false });
  render(await AgentReportsPage({ params }));
  expect(screen.getByRole("heading", { name: "No saved analyses yet" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save an analysis" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "New challenge report" })).not.toBeInTheDocument();
});

it("keeps context and its loader in the canonical settings shell without nested containers", async () => {
  const settled = render(await ProjectContextPage({ params }));
  const formClasses = settled.container.firstElementChild?.className;
  const labels = [...settled.container.querySelectorAll('label[for^="context-"]')].map(
    (label) => label.textContent,
  );
  const loading = render(await AgentWorkspaceLoading({ view: "context" }));
  const loadingBoundary = loading.container.querySelector(
    '[data-settings-loading-boundary="context"]',
  );
  expect(loadingBoundary?.className).toBe(formClasses);
  expect(
    loading.container.querySelector('[role="status"]')?.closest('[aria-busy="true"]'),
  ).toBeNull();
  expect(
    [...(loadingBoundary?.querySelectorAll("span.font-semibold") ?? [])].map(
      (node) => node.textContent,
    ),
  ).toEqual(labels);
  expect(loading.container.querySelectorAll("[data-project-context-field]")).toHaveLength(5);
  expect(loading.container.querySelectorAll("textarea")).toHaveLength(0);
  expect(settled.container.querySelectorAll("[data-settings-shell]")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Project Context" })).toHaveAttribute(
    "href",
    `/app/${project}/context`,
  );
  expect(screen.getByRole("link", { name: "Project Context" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(loading.container.querySelector('[data-slot="card"]')).toHaveClass("p-5");
});

it.each([
  ["reports", AgentReportsRouteLayout, "reports"],
  ["context", ProjectContextRouteLayout, "context"],
] as const)(
  "passes project permissions through the actual %s route layout",
  async (_name, Layout, view) => {
    mocks.permissions.mockResolvedValue({ canCreate: false, canEdit: false });
    const children = await AgentWorkspaceLoading({ view });
    const loading = render(await Layout({ children, params }));
    expect(mocks.permissions).toHaveBeenCalledWith(project);
    expect(loading.container.querySelectorAll("button")).toHaveLength(0);
    if (view === "context") {
      expect(loading.container.querySelectorAll("[data-project-context-field]")).toHaveLength(5);
      expect(loading.container.querySelectorAll("textarea")).toHaveLength(0);
    }
  },
);

it("reserves the detail frame without exposing interactive placeholders", async () => {
  const detail = render(
    <FeatureMessagesProvider locale="en" messages={{ ...shared, ...messages }} timeZone="UTC">
      {await AgentReportLoading()}
    </FeatureMessagesProvider>,
  );
  expect(detail.container.firstElementChild).toHaveClass("max-w-[1400px]");
  expect(detail.container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  expect(detail.container).toHaveTextContent(messages.agentWorkspace.back);
  expect(detail.container.querySelectorAll("a, button, input")).toHaveLength(0);
});
