import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  directMuiTableImport,
  escapedMuiTableImport,
  namedMuiTableImport,
  splitTableOpeningTag,
  tableMentionsOnly,
  tableSource,
} from "./data-table-guard-fixtures";
import {
  findTableOwnershipViolations,
  inspectTableSource,
  isTableFixturePath,
  mayContainTableOwnershipSyntax,
  readTrackedTablePaths,
  readTrackedTableSources,
  type TableOwnershipExemptions,
} from "./data-table-guard-helpers";

// Tables written before the shared DataTable existed. Each entry must be migrated and removed;
// the assertion below fails if an entry no longer contains a raw table, so the list cannot rot.
const temporaryMigrationPaths = new Set<string>([
  "components/backlinks/ReferringDomainsTable.tsx",
  "components/competitors/OrganicCompetitorDiscoveryTable.tsx",
  "components/competitors/SerpDetectedCompetitorsCard.tsx",
  "components/competitors/TopOpportunitiesCard.tsx",
]);

const exemptions: TableOwnershipExemptions = {
  // The Usagekit table primitive is the one adapter behind the registry's summary tables.
  permanentStaticPaths: new Set([
    "app/(static)/(marketing)/alternatives/[slug]/page.tsx",
    "components/usagekit/primitives/table.tsx",
    // Read-only tooltip summary, with caption/headers and no controls verified by its production test.
    "components/cost-estimate/HeaderProviderSpend.tsx",
  ]),
  permanentStaticRoots: ["components/marketing"],
  temporaryMigrationPaths,
};

describe("data table ownership guard", () => {
  it("includes every document-root layout after the route split", () => {
    // A checkout only guards the layouts it ships: the public snapshot excludes
    // the localized marketing route, so require the document-root layouts that
    // exist in this tree instead of a fixed private-tree list.
    const documentRootLayouts = [
      "app/(regional)/layout.tsx",
      "app/(marketing-current)/layout.tsx",
      "app/(marketing-localized)/[locale]/layout.tsx",
      "app/(static)/layout.tsx",
    ].filter((layoutPath) => existsSync(layoutPath));

    expect(readTrackedTablePaths()).toEqual(expect.arrayContaining(documentRootLayouts));
  });

  it("keeps tracked production tables limited to the migration and static-content lists", () => {
    const sources = readTrackedTableSources();
    const detectedMigrationPaths = new Set(
      sources
        .filter((source) => temporaryMigrationPaths.has(source.path))
        .filter((source) => inspectTableSource(source).length > 0)
        .map((source) => source.path),
    );

    expect([...detectedMigrationPaths].sort()).toEqual([...temporaryMigrationPaths].sort());
    expect(findTableOwnershipViolations(sources, exemptions)).toEqual([]);
  });

  it("detects split raw-table tags and both supported MUI import forms", () => {
    expect(
      inspectTableSource(tableSource("components/feature/RawTable.tsx", splitTableOpeningTag)),
    ).toEqual([
      expect.objectContaining({ kind: "html-table", path: "components/feature/RawTable.tsx" }),
    ]);
    expect(
      inspectTableSource(tableSource("components/feature/DirectTable.tsx", directMuiTableImport)),
    ).toEqual([
      expect.objectContaining({
        kind: "mui-table-import",
        path: "components/feature/DirectTable.tsx",
      }),
    ]);
    expect(
      inspectTableSource(tableSource("components/feature/NamedTable.tsx", namedMuiTableImport)),
    ).toEqual([
      expect.objectContaining({
        kind: "mui-table-import",
        path: "components/feature/NamedTable.tsx",
      }),
    ]);
  });

  it("does not treat comments or string diagnostics as imports or JSX", () => {
    expect(
      inspectTableSource(tableSource("components/feature/Notes.tsx", tableMentionsOnly)),
    ).toEqual([]);
  });

  it("only fast-paths source without supported table syntax", () => {
    expect(mayContainTableOwnershipSyntax('export const body = <div role="row" />;')).toBe(false);
    expect(mayContainTableOwnershipSyntax('export const label = "table";')).toBe(false);
    expect(mayContainTableOwnershipSyntax(splitTableOpeningTag)).toBe(true);
    expect(mayContainTableOwnershipSyntax(escapedMuiTableImport)).toBe(true);
  });

  it("does not fast-path supported raw-table and escaped MUI import violations", () => {
    const sources = [
      tableSource("components/feature/RawTable.tsx", splitTableOpeningTag),
      tableSource("components/feature/DirectTable.tsx", directMuiTableImport),
      tableSource("components/feature/NamedTable.tsx", namedMuiTableImport),
      tableSource("components/feature/EscapedTable.tsx", escapedMuiTableImport),
    ];

    expect(findTableOwnershipViolations(sources, exemptions)).toEqual([
      expect.objectContaining({ kind: "html-table", path: "components/feature/RawTable.tsx" }),
      expect.objectContaining({
        kind: "mui-table-import",
        path: "components/feature/DirectTable.tsx",
      }),
      expect.objectContaining({
        kind: "mui-table-import",
        path: "components/feature/NamedTable.tsx",
      }),
      expect.objectContaining({
        kind: "mui-table-import",
        path: "components/feature/EscapedTable.tsx",
      }),
    ]);
  });

  it("keeps fixture classification separate from production exceptions", () => {
    expect(isTableFixturePath("components/feature/Table.test.tsx")).toBe(true);
    expect(isTableFixturePath("components/feature/Table.stories.tsx")).toBe(true);
    expect(isTableFixturePath("components/feature/__fixtures__/Table.tsx")).toBe(true);
    expect(isTableFixturePath("components/feature/Table.tsx")).toBe(false);

    const adminPath = "components/admin/AdminDashboard.tsx";
    const productionPath = "components/feature/NewProductionTable.tsx";
    const sources = [
      tableSource(adminPath, splitTableOpeningTag),
      tableSource(productionPath, splitTableOpeningTag),
      tableSource("components/feature/NewProductionTable.test.tsx", splitTableOpeningTag),
    ];

    expect(findTableOwnershipViolations(sources, exemptions)).toEqual([
      expect.objectContaining({ kind: "html-table", path: adminPath }),
      expect.objectContaining({ kind: "html-table", path: productionPath }),
    ]);
  });

  it("keeps permanent static-content exemptions exact", () => {
    const sources = [
      tableSource("components/marketing/content/StaticMatrix.tsx", splitTableOpeningTag),
      tableSource("components/cost-estimate/HeaderProviderSpend.tsx", splitTableOpeningTag),
      tableSource("components/cost-estimate/OtherBudgetTable.tsx", splitTableOpeningTag),
      tableSource("app/(static)/(marketing)/alternatives/[slug]/page.tsx", splitTableOpeningTag),
      tableSource("app/(static)/(marketing)/alternatives/page.tsx", splitTableOpeningTag),
    ];

    expect(findTableOwnershipViolations(sources, exemptions)).toEqual([
      expect.objectContaining({
        kind: "html-table",
        path: "components/cost-estimate/OtherBudgetTable.tsx",
      }),
      expect.objectContaining({
        kind: "html-table",
        path: "app/(static)/(marketing)/alternatives/page.tsx",
      }),
    ]);
  });
});
