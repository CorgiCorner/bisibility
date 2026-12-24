import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { ProjectRankTrackerMessages } from "@/components/rank-tracker/ProjectRankTrackerMessages";
import { ProjectWriteModeProvider } from "@/components/shell/ProjectWriteModeProvider";
import { mergeMessageCatalogs } from "@/i18n/catalog-contract";
import type { AppLocale } from "@/i18n/config";
import { appPath } from "@/lib/routing/app-path";
import rankTrackerMessages from "@/messages/core/en/project-rank-tracker.json";
import sharedMessages from "@/messages/core/en/shared.json";
import { fireEvent, render as renderDom, screen, waitFor } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { KeywordsEmptyState } from "./KeywordsEmptyState";

function render(children: ReactNode) {
  return renderDom(<ProjectRankTrackerMessages>{children}</ProjectRankTrackerMessages>);
}

type EmptyStateProps = ComponentProps<typeof KeywordsEmptyState>;

function renderEmpty(
  providerConnected?: boolean,
  overrides: Partial<EmptyStateProps> = {},
  writeMode: "active" | "migration_hold" = "active",
) {
  const props = {
    canCreateKeyword: true,
    canManageProviders: true,
    importTopQueriesAction: vi.fn(async () => ({ queries: ["rank tracker"] })),
    onImportCsv: vi.fn(),
    onImportQueries: vi.fn(),
    projectId: "prj_1",
    providerConnected,
    searchConsoleConnected: true,
    ...overrides,
  } satisfies EmptyStateProps;
  render(
    <ProjectWriteModeProvider projectRef="prj_1" writeMode={writeMode}>
      <KeywordsEmptyState {...props} />
    </ProjectWriteModeProvider>,
  );
  return props;
}

describe("KeywordsEmptyState", () => {
  it("offers one split import control and leaves adding to the header", () => {
    const props = renderEmpty(true);

    expect(screen.getByRole("heading", { name: "No keywords yet" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Rank tracker" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add keywords?$/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(2);
    const searchConsole = screen.getByRole("button", { name: "Import from Search Console" });
    const options = screen.getByRole("button", { name: "Import keywords" });
    for (const button of [searchConsole, options]) {
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute("data-variant", "secondary");
    }
    fireEvent.click(options);
    fireEvent.click(screen.getByRole("menuitem", { name: "Import CSV" }));
    expect(props.onImportCsv).toHaveBeenCalledOnce();
    expect(props.importTopQueriesAction).not.toHaveBeenCalled();
  });

  it("offers CSV directly when Search Console is not connected", () => {
    const props = renderEmpty(true, { searchConsoleConnected: false });

    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Import CSV" }));
    expect(props.onImportCsv).toHaveBeenCalledOnce();
  });

  it("keeps the frozen-main mark and short no-market prompt", () => {
    renderEmpty(true, { hasMarkets: false });

    expect(screen.getByRole("heading", { name: "Start with your first market" })).toHaveClass(
      "text-[18px]",
    );
    expect(screen.getByRole("img", { name: "Rank tracker" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "A market is the country, location and language you rank in. Add one with your first keywords.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/adding another market later/i)).not.toBeInTheDocument();
  });

  it("uses injected non-English list-empty messages", () => {
    const localizedMessages = {
      ...rankTrackerMessages,
      projectRankTracker: {
        ...rankTrackerMessages.projectRankTracker,
        list: {
          ...rankTrackerMessages.projectRankTracker.list,
          empty: {
            ...rankTrackerMessages.projectRankTracker.list.empty,
            moduleLabel: "Seguimiento de posiciones",
            noKeywordsDescription: "Añade palabras clave para seguir tus posiciones.",
            noKeywordsTitle: "Aún no hay palabras clave",
          },
        },
      },
    };

    renderDom(
      <FeatureMessagesProvider
        locale={"es-ES" as AppLocale}
        messages={mergeMessageCatalogs(sharedMessages, localizedMessages)}
        timeZone="UTC"
      >
        <ProjectWriteModeProvider projectRef="prj_1" writeMode="active">
          <KeywordsEmptyState
            canCreateKeyword
            canManageProviders
            onImportCsv={vi.fn()}
            onImportQueries={vi.fn()}
            projectId="prj_1"
          />
        </ProjectWriteModeProvider>
      </FeatureMessagesProvider>,
    );

    expect(screen.getByRole("heading", { name: "Aún no hay palabras clave" })).toBeVisible();
    expect(screen.getByText("Añade palabras clave para seguir tus posiciones.")).toBeVisible();
    expect(screen.getByRole("img", { name: "Seguimiento de posiciones" })).toBeVisible();
    expect(screen.queryByText("No keywords yet")).not.toBeInTheDocument();
  });

  it("hides create paths below member", () => {
    renderEmpty(false, { canCreateKeyword: false, canManageProviders: false });

    expect(
      screen.queryByRole("button", { name: "Import from Search Console" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import keywords" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import CSV" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Providers$/i })).not.toBeInTheDocument();
  });

  it("hides the checks-consequence note when a provider is connected", () => {
    renderEmpty(true);

    expect(screen.queryByText(/Choose a data source in/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Providers$/i })).not.toBeInTheDocument();
  });

  it("states the truthful checks consequence when no provider is connected", () => {
    renderEmpty(false);

    expect(screen.getByText(/Choose a data source in/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Providers$/i })).toHaveAttribute(
      "href",
      "/app/prj_1/providers",
    );
  });

  it("omits the connection prompt when Search Console is not connected", () => {
    renderEmpty(true, { searchConsoleConnected: false });

    expect(screen.queryByText("Connect Search Console")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Import from Search Console" }),
    ).not.toBeInTheDocument();
  });

  it("opens the suggestion picker and imports the confirmed queries", async () => {
    const onImportQueries = vi.fn();
    renderEmpty(true, {
      importTopQueriesAction: vi.fn(async () => ({
        hidden: [],
        hiddenCount: 0,
        queries: ["rank tracker", "seo api"],
        suggestions: [
          { clicks: 9, impressions: 90, query: "rank tracker" },
          { clicks: 4, impressions: 40, query: "seo api" },
        ],
      })),
      onImportQueries,
    });

    fireEvent.click(screen.getByRole("button", { name: "Import from Search Console" }));

    const confirm = await screen.findByRole("button", { name: /Add 2 keywords/i });
    expect(screen.getByText(/\+2 keywords = \+0 checks\/mo/)).toBeVisible();
    fireEvent.click(confirm);

    expect(onImportQueries).toHaveBeenCalledWith(["rank tracker", "seo api"]);
  });

  it("links to Integrations when no Search Console source is connected", async () => {
    renderEmpty(true, {
      importTopQueriesAction: vi.fn(async () => ({ queries: [], reason: "no_source" as const })),
    });

    fireEvent.click(screen.getByRole("button", { name: "Import from Search Console" }));

    expect(await screen.findByText("No Search Console source is connected.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Providers" })).toHaveAttribute(
      "href",
      appPath("prj_1", "providers"),
    );
  });

  it("links to reconnect when Search Console authorization is dead", async () => {
    renderEmpty(true, {
      importTopQueriesAction: vi.fn(async () => ({
        queries: [],
        reason: "needs_reauth" as const,
      })),
    });

    fireEvent.click(screen.getByRole("button", { name: "Import from Search Console" }));

    expect(await screen.findByText("Google authorization has expired.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Reconnect your Google account" })).toHaveAttribute(
      "href",
      appPath("prj_1", "providers"),
    );
  });

  it("explains an empty Search Console result", async () => {
    renderEmpty(true, { importTopQueriesAction: vi.fn(async () => ({ queries: [] })) });

    fireEvent.click(screen.getByRole("button", { name: "Import from Search Console" }));

    expect(
      await screen.findByText(
        "No queries observed yet - new Search Console properties can take a few days.",
      ),
    ).toBeInTheDocument();
  });

  it("shows a friendly provider error", async () => {
    renderEmpty(true, {
      importTopQueriesAction: vi.fn(async () => {
        throw new Error("Rate limited, try again shortly.");
      }),
    });

    fireEvent.click(screen.getByRole("button", { name: "Import from Search Console" }));

    expect(
      await screen.findByText("Search Console is busy. Try again shortly."),
    ).toBeInTheDocument();
  });

  it("disables all mutation paths in read-only mode", async () => {
    const props = renderEmpty(true, {}, "migration_hold");

    expect(screen.getByRole("button", { name: "Import from Search Console" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Import keywords" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Import from Search Console" }));
    await waitFor(() => expect(props.importTopQueriesAction).not.toHaveBeenCalled());
  });
});
