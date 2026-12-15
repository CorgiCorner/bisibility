import { readFileSync } from "node:fs";
import CompetitorsSettingsLoading from "@/app/(regional)/app/(workspace)/[project]/settings/(sections)/competitors/loading";
import { AdvancedSettingsLoading } from "@/components/settings/advanced/AdvancedSettingsLoading";
import { ConversionsSettingsRouteLoading } from "@/components/settings/conversions/ConversionsSettingsLoading";
import { DataSourcesSettingsRouteLoading } from "@/components/settings/data-sources/DataSourcesSettingsLoading";
import { DevelopersLoading } from "@/components/settings/developers/DevelopersLoading";
import { GeneralSettingsRouteLoading } from "@/components/settings/general/GeneralSettingsLoading";
import { NotificationsRouteLoading } from "@/components/settings/notifications/NotificationsLoading";
import { LegacySettingsHashRedirect } from "@/components/settings/shell/LegacySettingsHashRedirect";
import { SettingsCard } from "@/components/settings/shell/SettingsCard";
import { SettingsLoadingUsageProvider } from "@/components/settings/shell/SettingsLoadingUsageContext";
import { SettingsShell, SettingsShellFrame } from "@/components/settings/shell/SettingsShell";
import {
  FieldWidths as FieldWidthsStory,
  Loading as LoadingStory,
} from "@/components/settings/shell/SettingsShell.stories";
import {
  SettingsField,
  settingsFieldWidths,
} from "@/components/settings/shell/settings-field-widths";
import {
  settingsCardGeometryClassNames,
  settingsCardNaturalFrameClassName,
  settingsContentColumnClassName,
  settingsShellFrameClassName,
  settingsShellGridClassName,
} from "@/components/settings/shell/settings-layout";
import {
  legacySettingsHashMap,
  resolveLegacySettingsHash,
  settingsSections,
} from "@/components/settings/shell/settings-sections";
import { SettingsTagsRouteLoading } from "@/components/settings/tags/SettingsTagsLoading";
import { TeamSettingsLoading } from "@/components/settings/team/TeamSettingsLoading";
import { TrackingSettingsRouteLoading } from "@/components/settings/tracking/TrackingSettingsLoading";
import {
  renderWithFeatureMessages,
  settingsShellFeatureTestMessages,
} from "@/i18n/test-support/render-with-feature-messages";
import { routerMock } from "@/tests/next-navigation";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const deployment = vi.hoisted(() => vi.fn(() => "cloud"));
vi.mock("@/lib/deployment/deployment", () => ({ deploymentMode: deployment }));

const projectRef = "prj_7Kd2Qf9m";

const nonEnglishSettingsShellMessages = {
  ...settingsShellFeatureTestMessages,
  projectSettingsShell: {
    ...settingsShellFeatureTestMessages.projectSettingsShell,
    card: {
      ...settingsShellFeatureTestMessages.projectSettingsShell.card,
      save: "Guardar",
      saved: "Guardado",
    },
    mobileSectionLabel: "Sección de ajustes",
    navigationLabel: "Secciones de ajustes",
    search: {
      ...settingsShellFeatureTestMessages.projectSettingsShell.search,
      empty: "No se encontraron ajustes. Prueba presupuesto o API.",
      label: "Buscar ajustes",
      placeholder: "Buscar ajustes...",
      results: "{count, plural, one {# ajuste encontrado} other {# ajustes encontrados}}",
      resultsLabel: "Resultados de ajustes",
      sections: {
        ...settingsShellFeatureTestMessages.projectSettingsShell.search.sections,
        providerUsage: "Proveedores / Uso",
      },
      entries: {
        ...settingsShellFeatureTestMessages.projectSettingsShell.search.entries,
        providerBudgets: {
          keywords: "presupuesto gasto límite",
          label: "Uso y presupuesto de proveedores",
        },
      },
    },
    sections: {
      ...settingsShellFeatureTestMessages.projectSettingsShell.sections,
      developers: "Desarrollo",
    },
  },
};

function render(ui: ReactElement) {
  return renderWithFeatureMessages(ui, { messages: settingsShellFeatureTestMessages });
}

const loadingBoundaries = [
  {
    activeSection: "general",
    name: "General",
    render: () => <GeneralSettingsRouteLoading />,
  },
  {
    activeSection: "tags",
    name: "Tags",
    render: () => <SettingsTagsRouteLoading />,
  },
  {
    activeSection: "tracking",
    name: "Tracking",
    render: () => <TrackingSettingsRouteLoading />,
  },
  {
    activeSection: "data-sources",
    name: "Data sources",
    render: () => <DataSourcesSettingsRouteLoading />,
  },
  {
    activeSection: "conversions",
    name: "Conversions",
    render: () => <ConversionsSettingsRouteLoading />,
  },
  {
    activeSection: "notifications",
    name: "Notifications",
    render: () => <NotificationsRouteLoading />,
  },
  { activeSection: "developers", name: "Developers", render: () => <DevelopersLoading /> },
  { activeSection: "team", name: "Team", render: () => <TeamSettingsLoading /> },
  { activeSection: "advanced", name: "Advanced", render: () => <AdvancedSettingsLoading /> },
  {
    activeSection: "competitors",
    name: "Competitors",
    render: () => <CompetitorsSettingsLoading />,
  },
] as const;

function Shell() {
  return (
    <SettingsShell activeSection="developers" projectRef={projectRef}>
      <SettingsCard title="Developer access">Ready for developer controls.</SettingsCard>
    </SettingsShell>
  );
}

describe("SettingsShell", () => {
  it("shows Usage as the active cloud story section", () => {
    render(
      <SettingsShellFrame activeSection="usage" projectRef={projectRef} showUsage>
        Account usage
      </SettingsShellFrame>,
    );
    const nav = document.querySelector("[data-settings-subnav]");
    if (!nav) throw new Error("Missing settings navigation");
    expect(
      within(nav as HTMLElement).getByRole("link", { name: "Usage", hidden: true }),
    ).toHaveAttribute("aria-current", "page");
  });

  beforeEach(() => {
    vi.clearAllMocks();
    deployment.mockReturnValue("cloud");
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("renders the mapped icons, active weight, and a single outboard current dot", () => {
    const { container } = render(<Shell />);
    const subnav = container.querySelector("[data-settings-subnav]");

    expect(settingsShellGridClassName).toContain("lg:grid-cols-[200px_minmax(0,760px)]");
    expect(subnav).toHaveClass("sticky", "top-6", "w-[200px]", "flex-col", "gap-0.5", "pl-3.5");
    expect(screen.getByRole("link", { name: "Developers" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(subnav?.querySelectorAll("[data-settings-subnav-icon] svg")).toHaveLength(
      settingsSections.length - 1,
    );
    expect(screen.queryByRole("link", { name: "Experimental" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Competitors" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Competitors" })).toHaveAttribute(
      "href",
      "/app/prj_7Kd2Qf9m/settings/competitors",
    );
    expect(screen.queryByRole("link", { name: "Markets" })).not.toBeInTheDocument();
    expect(subnav?.querySelector('[data-settings-subnav-icon="developers"]')).toHaveAttribute(
      "data-settings-subnav-icon-weight",
      "regular",
    );
    expect(subnav?.querySelector('[data-settings-subnav-icon="general"]')).toHaveAttribute(
      "data-settings-subnav-icon-weight",
      "regular",
    );
    expect(subnav?.querySelectorAll("[data-settings-subnav-current-dot]")).toHaveLength(1);
    expect(subnav?.querySelector("[data-settings-subnav-current-dot]")).toHaveClass(
      "absolute",
      "-left-2.5",
      "bg-accent-solid",
    );
    expect(subnav?.querySelectorAll(".rounded-full")).toHaveLength(1);
    expect(subnav?.querySelector(".bg-border")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Developers" })).toHaveClass("font-semibold");
    const currentLink = screen.getByRole("link", { name: "Developers" });
    const inactiveLink = screen.getByRole("link", { name: "General" });

    expect(currentLink).not.toHaveClass("bg-nav-active");
    expect(inactiveLink).toHaveClass("hover:bg-bg-sunken");
    expect(inactiveLink).not.toHaveClass("hover:bg-nav-active");
  });

  it("hides account usage from both navigation menus on self-host", async () => {
    deployment.mockReturnValue("self-host");
    const user = userEvent.setup();
    render(<Shell />);
    expect(screen.queryByRole("link", { name: "Usage" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Settings section" }));
    expect(screen.queryByRole("menuitem", { name: "Usage" })).toBeNull();
  });

  it("groups settings without duplicating links and keeps the same groups in the mobile menu", async () => {
    const user = userEvent.setup();
    render(<Shell />);
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    const measurement = within(nav).getByRole("region", { name: "Measurements" });
    expect(within(measurement).getByRole("link", { name: "Tracking" })).toBeInTheDocument();
    expect(within(measurement).getByRole("link", { name: "Data sources" })).toBeInTheDocument();
    expect(within(measurement).getByRole("link", { name: "Conversions" })).toBeInTheDocument();
    expect(within(measurement).queryByRole("link", { name: "General" })).toBeNull();
    expect(within(nav).getAllByRole("link")).toHaveLength(settingsSections.length - 1);
    for (const label of ["Project", "Measurements", "Team and billing", "Administration"])
      expect(within(nav).getByRole("heading", { name: label })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Settings section" }));
    expect(screen.getByRole("menu", { name: "Settings section" })).toHaveTextContent(
      "Measurements",
    );
    await user.click(screen.getByRole("menuitem", { name: "Tracking" }));
    expect(routerMock.push).toHaveBeenCalledWith(`/app/${projectRef}/settings/tracking`);
  });

  it("opens Project Context from settings and keeps its existing route active", async () => {
    const user = userEvent.setup();
    render(
      <SettingsShell activeSection="context" projectRef={projectRef}>
        <div>Context fields</div>
      </SettingsShell>,
    );
    const contextLink = screen.getByRole("link", { name: "Project Context" });
    expect(contextLink).toHaveAttribute("href", `/app/${projectRef}/context`);
    expect(contextLink).toHaveAttribute("aria-current", "page");
    await user.click(screen.getByRole("button", { name: "Settings section" }));
    await user.click(screen.getByRole("menuitem", { name: "Project Context" }));
    expect(routerMock.push).toHaveBeenCalledWith(`/app/${projectRef}/context`);
  });

  it("finds Project Context through settings search without changing the route", async () => {
    const user = userEvent.setup();
    render(<Shell />);
    await user.type(screen.getAllByRole("searchbox", { name: "Search settings" })[0], "audience");
    const contextLink = screen.getByRole("link", { name: /Project Context/ });
    expect(contextLink).toHaveAttribute("href", `/app/${projectRef}/context`);
  });

  it("uses the inset accent outline for keyboard focus instead of a ring", () => {
    render(<Shell />);

    const currentLink = screen.getByRole("link", { name: "Developers" });

    expect(currentLink).toHaveClass(
      "focus-visible:outline",
      "focus-visible:outline-2",
      "focus-visible:-outline-offset-2",
      "focus-visible:outline-accent-solid",
    );
    expect(currentLink.className).not.toContain("ring");
  });

  it("keeps documentation routes and repeated section labels out of the app shell", () => {
    render(<Shell />);

    expect(screen.queryByText("/settings/developers")).not.toBeInTheDocument();
  });

  it("uses MenuSelect as the mobile fallback and routes through the selected section", async () => {
    const user = userEvent.setup();
    render(<Shell />);

    await user.click(screen.getByRole("button", { name: "Settings section" }));
    expect(screen.getAllByRole("menuitem", { name: "Competitors" })).toHaveLength(1);
    expect(screen.queryByRole("menuitem", { name: "Experimental" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Developers" }));

    expect(routerMock.push).toHaveBeenCalledWith("/app/prj_7Kd2Qf9m/settings/developers");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("searches translated labels and preserves the canonical integration usage destination", async () => {
    const user = userEvent.setup();
    render(<Shell />);

    await user.type(screen.getAllByRole("searchbox", { name: "Search settings" })[0], "budget");

    const links = screen.getAllByRole("link", { name: /Provider budgets and usage/i });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/app/prj_7Kd2Qf9m/usage#provider-usage");
    expect(links[0]).toHaveTextContent("Providers / Usage");
    expect(screen.getByRole("list", { name: "Matching settings" })).toBeInTheDocument();
  });

  it("uses the injected settings catalog for the real client subnavigation and search flow", async () => {
    const user = userEvent.setup();
    renderWithFeatureMessages(<Shell />, {
      locale: "es-ES",
      messages: nonEnglishSettingsShellMessages,
    });

    expect(screen.getByRole("navigation", { name: "Secciones de ajustes" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Desarrollo" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();

    const search = screen.getAllByRole("searchbox", { name: "Buscar ajustes" })[0];
    await user.type(search, "presupuesto");

    const result = screen.getByRole("link", { name: /Uso y presupuesto de proveedores/i });
    expect(result).toHaveAttribute("href", "/app/prj_7Kd2Qf9m/usage#provider-usage");
    expect(result).toHaveTextContent("Proveedores / Uso");
    expect(screen.getByRole("list", { name: "Resultados de ajustes" })).toBeInTheDocument();
    expect(screen.getByText("1 ajuste encontrado")).toBeVisible();

    await user.keyboard("{Enter}");
    expect(routerMock.push).toHaveBeenCalledWith("/app/prj_7Kd2Qf9m/usage#provider-usage");
  });

  it("translates the empty-search guidance", async () => {
    const user = userEvent.setup();
    render(<Shell />);

    await user.type(screen.getAllByRole("searchbox", { name: "Search settings" })[0], "void");

    expect(screen.getByRole("status")).toHaveTextContent(
      "No settings found. Try timezone, API key or budget.",
    );
  });

  it("uses one content width below lg and the 760px column from lg", () => {
    expect(settingsShellFrameClassName).toBe("mx-auto w-full lg:max-w-[1040px]");
    expect(settingsContentColumnClassName).toBe("min-w-0 w-full lg:max-w-[760px]");
    expect(settingsCardNaturalFrameClassName).toContain("w-full lg:max-w-[760px]");
    expect(settingsShellGridClassName).toContain("lg:grid-cols-[200px_minmax(0,760px)]");

    const { container } = render(<Shell />);
    const shell = container.querySelector("[data-settings-shell]");
    const column = shell?.querySelector(":scope > div > div.min-w-0");
    const menu = column?.querySelector(".lg\\:hidden");

    expect(shell).toHaveClass("w-full", "lg:max-w-[1040px]");
    expect(shell).not.toHaveClass("max-w-[1040px]");
    expect(column).toHaveClass("w-full", "lg:max-w-[760px]");
    expect(column).not.toHaveClass("max-w-[760px]");
    expect(menu).toBeTruthy();
  });

  it("removes section and ancestor width caps below lg without targeting inner fields", () => {
    const css = readFileSync("components/settings/shell/SettingsShell.module.css", "utf8");
    expect(css).toContain("@media (width < 1024px)");
    expect(css).toContain(':where([data-slot="card"], :has([data-slot="card"]))');
    expect(css).toContain(':not(:where([data-slot="card"] *))');
    expect(css).toContain("max-width: none");
    const { container } = render(<Shell />);
    expect(container.querySelector("[data-settings-content]")).toHaveClass("w-full");
  });

  it("keeps the shared settled card on its geometry contract", () => {
    const { container } = render(
      <SettingsCard className={settingsCardGeometryClassNames.form} title="Settled">
        Settled content.
      </SettingsCard>,
    );
    expect(container.querySelector('[data-settings-card-frame="settled"]')).toHaveClass(
      "lg:max-w-[760px]",
      "min-h-[376px]",
      "rounded-card",
      "p-5",
      "lg:min-h-0",
      "lg:h-[324px]",
    );
  });

  it.each(loadingBoundaries)(
    "$name uses the shared route frame without a stale pathname header",
    ({ activeSection, render: renderBoundary }) => {
      const { container } = render(
        <SettingsLoadingUsageProvider showUsage>{renderBoundary()}</SettingsLoadingUsageProvider>,
      );
      const boundary = container.querySelector("[data-settings-loading-boundary]");
      const subnav = boundary?.querySelector("[data-settings-loading-subnav]");
      const rows = subnav?.querySelectorAll("[data-settings-loading-subnav-row]");
      const activeRows = subnav?.querySelectorAll('[data-settings-loading-subnav-active="true"]');

      expect(boundary).toHaveAttribute("data-settings-loading-boundary", activeSection);
      expect(boundary?.children).toHaveLength(1);
      expect(boundary?.firstElementChild).toHaveAttribute("data-settings-loading-grid", "");
      expect(
        boundary?.querySelector(
          "[data-settings-loading-grid] > div.min-w-0 [data-settings-loading-mobile-menu]",
        ),
      ).toBeTruthy();
      expect(
        boundary?.querySelector("[data-settings-loading-mobile-menu] [data-settings-loading-bar]"),
      ).toHaveClass("h-8.5", "w-full");
      expect(
        boundary?.querySelector("[data-settings-loading-route-header]"),
      ).not.toBeInTheDocument();
      expect(settingsShellGridClassName).toContain("lg:grid-cols-[200px_minmax(0,760px)]");
      expect(boundary?.querySelectorAll("[data-settings-loading-subnav]")).toHaveLength(1);
      expect(subnav).toHaveClass(
        "sticky",
        "top-6",
        "hidden",
        "w-[200px]",
        "self-start",
        "flex-col",
        "gap-0.5",
        "pl-3.5",
        "lg:flex",
      );
      expect(rows).toHaveLength(settingsSections.length - 1);
      expect(subnav?.querySelectorAll("[data-settings-loading-subnav-icon-slot]")).toHaveLength(
        settingsSections.length - 1,
      );
      expect(activeRows).toHaveLength(1);
      expect(activeRows?.[0]).toHaveAttribute("data-settings-loading-subnav-row", activeSection);
      expect(subnav?.querySelectorAll("[data-settings-loading-subnav-active-dot]")).toHaveLength(1);
      expect(subnav?.querySelector("[data-settings-loading-subnav-active-dot]")).toHaveClass(
        "absolute",
        "-left-2.5",
        "h-1.5",
        "w-1.5",
      );

      for (const row of rows ?? []) {
        expect(row).toHaveClass("h-10", "gap-2.5", "rounded-control", "px-[11px]");
      }
      for (const iconSlot of subnav?.querySelectorAll("[data-settings-loading-subnav-icon-slot]") ??
        []) {
        expect(iconSlot).toHaveClass("h-[30px]", "w-[30px]");
      }
    },
  );

  it("publishes the field width tokens as semantic markers", () => {
    const { container } = render(
      <>
        <SettingsField width="field" />
        <SettingsField width="full" />
      </>,
    );

    expect(container.querySelector('[data-settings-field-width="field"]')).toHaveClass(
      "max-w-[340px]",
    );
    expect(container.querySelector('[data-settings-field-width="full"]')).toHaveClass(
      "max-w-[640px]",
    );
  });

  // Settings offers ONE input width. A second one is how the page drifted back to a column of
  // controls that stepped between 240px, 260px and 400px, so the token set is asserted here.
  it("offers a single input width next to the card-wide one", () => {
    expect([...Object.keys(settingsFieldWidths)].sort()).toEqual(["field", "full"]);
    expect(settingsFieldWidths.field).toBe(340);
  });

  it("gives isolated Storybook states truthful level-one headings", () => {
    const fieldWidthsRender = FieldWidthsStory.render;
    const loadingRender = LoadingStory.render;

    expect(fieldWidthsRender).toBeDefined();
    expect(loadingRender).toBeDefined();

    render(
      <>
        {fieldWidthsRender?.({} as never, {} as never)}
        {loadingRender?.({} as never, {} as never)}
      </>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Settings field widths" })).toHaveClass(
      "sr-only",
    );
    expect(screen.getByRole("heading", { level: 1, name: "Settings loading state" })).toHaveClass(
      "sr-only",
    );
  });

  it("maps every legacy section hash to a settings route", () => {
    expect(legacySettingsHashMap).toEqual({
      "#api-keys": "developers",
      "#migration": "advanced",
      "#provider-usage": "provider-usage",
      "#usage-billing": "billing",
    });
    expect(resolveLegacySettingsHash("#api-keys")).toBe("developers");
    expect(resolveLegacySettingsHash("#unknown")).toBeUndefined();
  });

  it.each(Object.entries(legacySettingsHashMap))(
    "redirects legacy hash %s client-side after the new route has rendered",
    (hash, section) => {
      window.history.replaceState({}, "", `/app/${projectRef}/settings/general${hash}`);
      render(<LegacySettingsHashRedirect projectRef={projectRef} />);

      expect(routerMock.replace).toHaveBeenCalledWith(
        section === "provider-usage"
          ? `/app/${projectRef}/usage`
          : `/app/${projectRef}/settings/${section}`,
      );
    },
  );
});
