import fs from "node:fs";
import path from "node:path";
import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const REDIRECT_FN_NAMES = new Set(["redirect", "permanentRedirect", "redirectLegacyAdmin"]);

const isAppRoutePath = (rel: string) => /^app\/\(regional\)(?:\/\([^/]+\))?\/app(?:\/|$)/.test(rel);
const isCheckedRoutePath = (rel: string) => isAppRoutePath(rel) || /^app\/\(static\)\/\(marketing\)\/blog(?:\/|$)/.test(rel);

const IN_PAGE_SKELETON_FILES = [
  "components/search-insights/SearchInsightsSignalChips.tsx",
  "components/search-insights/SearchInsightsClicksChart.tsx",
  "components/keywords/serp-playground/SerpPlaygroundResults.tsx",
  "components/agent-reports/AgentReportsLayout.tsx",
  "components/ui/ConclusionSubtitle.tsx",
  "components/research/ResearchIdleLoading.tsx",
  "components/project-context/ProjectContextLayout.tsx",
  "components/marketing/content/loading/primitives.tsx",
  "components/ui/SummaryStrip.tsx",
] as const;

const EXTRA_PULSE_AND_STATUS_FILES = [
  "components/project-runs/ProjectRunsLoading.tsx",
  "components/search-insights/ai-search/AiSearchLiveTable.tsx",
  "components/usagekit/usage-overview-card.tsx",
  "components/usagekit/exceptions-list-view.tsx",
  "components/usagekit/budget-card.tsx",
  "components/usagekit/usage-table-view.tsx",
  "components/usagekit/usage-summary-cards.tsx",
  "components/usagekit/provider-project-chain.tsx",
  "components/ai-tracking/TrackingHistoryPanel.tsx",
  "components/ai-tracking/PromptResearchKeyword.tsx",
  "components/action-payment/ActionPaymentReview.tsx",
  "components/site-audit/SiteAuditPages.tsx",
  "components/admin/redesign/OssRecovery.tsx",
  "components/admin/redesign/OssAdministration.tsx",
  "components/admin/redesign/OssAccountsTable.tsx",
  "components/search-insights/SearchInsightsMenu.tsx",
  "components/search-insights/drawers/TrackQueryDialog.tsx",
  "components/search-insights/drawers/SearchInsightsDrawer.tsx",
  "components/onboarding/steps/StepVerifyDomain.tsx",
  "components/marketing/system/SystemPage.tsx",
  "components/timeline/TimelineLoading.tsx",
  "components/ai-research/AiResearchPageLoading.tsx",
] as const;

const USAGEKIT_LOADING_RADIUS_FILES = [
  "components/usagekit/usage-overview-card.tsx",
  "components/usagekit/exceptions-list-view.tsx",
  "components/usagekit/usage-table-view.tsx",
  "components/usagekit/usage-summary-cards.tsx",
] as const;

/** Catch-all passthrough segments whose page resolves and renders dynamic feature UIs. */
const PASSTHROUGH_PAGE_DIRS = new Set([
  "app/(regional)/app/(workspace)/[project]/@context/[...page]",
  "app/(regional)/app/(workspace)/[project]/@context/m/[market]/[...page]",
]);

/** Pure-redirect segments that intentionally render a shell or bookmarked loading boundary. */
const DOCUMENTED_REDIRECT_BOUNDARY_DIRS = new Set([
  "app/(regional)/app",
  "app/(regional)/app/admin",
  "app/(regional)/app/(workspace)/[project]/overview",
]);

function walkFiles(dir: string, predicate: (filePath: string) => boolean, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(fullPath, predicate, out);
    else if (predicate(fullPath)) out.push(fullPath);
  }
  return out;
}

function collectRouteFiles(baseName: "page.tsx" | "loading.tsx", appOnly = false): string[] {
  const paths = new Set<string>();
  const dirs = appOnly ? ["app/(regional)"] : ["app/(regional)", "app/(static)/(marketing)/blog"];
  for (const sub of dirs) {
    for (const fullPath of walkFiles(path.join(ROOT, sub), (p) => path.basename(p) === baseName)) {
      const rel = path.relative(ROOT, fullPath).split(path.sep).join("/");
      if (appOnly ? isAppRoutePath(rel) : isCheckedRoutePath(rel)) paths.add(rel);
    }
  }
  return [...paths].sort();
}

function collectPublicComponentLoadings(): string[] {
  return walkFiles(path.join(ROOT, "components"), (p) => {
    const rel = path.relative(ROOT, p).split(path.sep).join("/");
    if (rel.startsWith("components/marketing/") || rel.startsWith("components/private/")) return false;
    const base = path.basename(p);
    if (!base.endsWith(".tsx") || /\.test\.|\.stories\./.test(base)) return false;
    return /Loading|Skeleton/i.test(base);
  })
    .map((p) => path.relative(ROOT, p).split(path.sep).join("/"))
    .sort();
}

function hasAsyncModifier(node: ts.Node): boolean {
  return ts.canHaveModifiers(node) && Boolean(ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword));
}

function inspectTsxAst(filePath: string, source: string) {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let hasJsx = false;
  let callsRedirect = false;
  let hasAsyncDefault = false;
  const asyncNames = new Set<string>();

  function visit(node: ts.Node) {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) hasJsx = true;
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && REDIRECT_FN_NAMES.has(node.expression.text)) {
      callsRedirect = true;
    }
    if (ts.isFunctionDeclaration(node) && node.name && hasAsyncModifier(node)) asyncNames.add(node.name.text);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && hasAsyncModifier(node.initializer)) {
      asyncNames.add(node.name.text);
    }
    if (ts.isFunctionDeclaration(node) && hasAsyncModifier(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) {
      hasAsyncDefault = true;
    }
    if (ts.isExportAssignment(node) && !node.isExportEquals) {
      if (hasAsyncModifier(node.expression)) hasAsyncDefault = true;
      if (ts.isIdentifier(node.expression) && asyncNames.has(node.expression.text)) hasAsyncDefault = true;
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return { hasJsx, callsRedirect, hasAsyncDefault };
}

const LIVE_COMPONENTS = new Set(["LoadingStatus", "ActionPaymentLoading", "TrackingTrends"]);

function findAriaNestingViolations(relPath: string, source: string): string[] {
  const sf = ts.createSourceFile(relPath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const violations = new Set<string>();
  const getAttr = (attrs: ts.JsxAttributes, name: string) =>
    attrs.properties.find(
      (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && ts.isIdentifier(p.name) && p.name.text === name,
    );
  const isTruthyAria = (attr?: ts.JsxAttribute) =>
    Boolean(attr) &&
    (!attr?.initializer ||
      (ts.isStringLiteral(attr.initializer)
        ? attr.initializer.text !== "false"
        : !ts.isJsxExpression(attr.initializer) || attr.initializer.expression?.kind !== ts.SyntaxKind.FalseKeyword));
  const liveRoles = (attr?: ts.JsxAttribute): string[] => {
    const roles = new Set<string>();
    const visit = (n: ts.Node) => {
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && (n.text === "status" || n.text === "alert")) {
        roles.add(n.text);
      }
      ts.forEachChild(n, visit);
    };
    if (attr?.initializer) visit(attr.initializer);
    return [...roles];
  };
  const check = (tag: string, attrs: ts.JsxAttributes, inBusy: boolean, inHidden: boolean) => {
    const explicitBusy = isTruthyAria(getAttr(attrs, "aria-busy"));
    const isLoadingRegion = tag === "LoadingRegion";
    const hidden = isTruthyAria(getAttr(attrs, "aria-hidden"));
    const roles = liveRoles(getAttr(attrs, "role"));
    if (LIVE_COMPONENTS.has(tag) || (isLoadingRegion && Boolean(getAttr(attrs, "label") || getAttr(attrs, "statusText")))) {
      roles.push(tag);
    }
    for (const role of roles) {
      if (inBusy || explicitBusy) violations.add(`${relPath}: ${role} inside/on aria-busy`);
      if (inHidden || hidden) violations.add(`${relPath}: ${role} inside/on aria-hidden`);
    }
    if ((explicitBusy || isLoadingRegion) && (inHidden || hidden)) {
      violations.add(`${relPath}: aria-busy inside/on aria-hidden`);
    }
    return { busy: inBusy || explicitBusy || isLoadingRegion, hidden: inHidden || hidden || isLoadingRegion };
  };
  const walk = (node: ts.Node, inBusy: boolean, inHidden: boolean) => {
    if (ts.isJsxSelfClosingElement(node)) {
      check(node.tagName.getText(sf), node.attributes, inBusy, inHidden);
      return;
    }
    if (ts.isJsxElement(node)) {
      const next = check(node.openingElement.tagName.getText(sf), node.openingElement.attributes, inBusy, inHidden);
      for (const child of node.children) walk(child, next.busy, next.hidden);
      return;
    }
    ts.forEachChild(node, (child) => walk(child, inBusy, inHidden));
  };
  walk(sf, false, false);
  return [...violations];
}

const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");

describe("loading pages conformance", () => {
  it("provides a colocated loading.tsx for every app route except explicit passthrough segments", () => {
    const missing = collectRouteFiles("page.tsx", true)
      .map((pageRel) => path.dirname(pageRel))
      .filter((dirRel) => !PASSTHROUGH_PAGE_DIRS.has(dirRel))
      .filter((dirRel) => !fs.existsSync(path.join(ROOT, dirRel, "loading.tsx")));
    expect(missing).toEqual([]);
  });

  it("never calls getTranslations inside any loading.tsx route boundary", () => {
    const offenders = walkFiles(path.join(ROOT, "app"), (p) => path.basename(p) === "loading.tsx")
      .filter((filePath) => /\bgetTranslations\b/.test(fs.readFileSync(filePath, "utf8")))
      .map((filePath) => path.relative(ROOT, filePath));
    expect(offenders).toEqual([]);
  });

  it("keeps skeletons free of em dashes, bare pulse, mixed ARIA, raw/arbitrary radii, and bordered pulse", () => {
    const strictTargets = [...new Set([...collectRouteFiles("loading.tsx"), ...collectPublicComponentLoadings(), ...IN_PAGE_SKELETON_FILES])];
    const allPulseTargets = [...new Set([...strictTargets, ...EXTRA_PULSE_AND_STATUS_FILES])];
    expect(strictTargets.length).toBeGreaterThan(25);

    const violations: string[] = [];
    for (const relPath of allPulseTargets) {
      const raw = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      const source = stripComments(raw);
      if (raw.includes("\u2014")) violations.push(`${relPath}: U+2014 em dash`);
      if (/(?<!motion-safe:)animate-pulse/.test(source)) violations.push(`${relPath}: bare animate-pulse`);
      if (/<[^<>]*\baria-hidden\b[^<>]*\baria-busy\b|<[^<>]*\baria-busy\b[^<>]*\baria-hidden\b/.test(source)) {
        violations.push(`${relPath}: mixed aria-hidden and aria-busy`);
      }
      if (/<Card\b[^<>]*animate-pulse|<[^<>]*(?<!bg-)\bborder\b[^"'`<>]*animate-pulse|<[^<>]*animate-pulse[^"'`<>]*\b(?<!bg-)border\b/.test(source)) {
        violations.push(`${relPath}: animate-pulse on bordered element`);
      }
      if (strictTargets.includes(relPath) && /(?<=[\s"'`])rounded(?:-(?:sm|md|lg|xl|2xl|\[[^\]]+\]))?(?=[\s"'`])/.test(source)) {
        violations.push(`${relPath}: raw or arbitrary rounded radius token`);
      }
    }
    for (const relPath of USAGEKIT_LOADING_RADIUS_FILES) {
      const source = stripComments(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
      if (/\brounded-xl\b/.test(source)) violations.push(`${relPath}: non-semantic rounded-xl`);
    }
    expect(violations).toEqual([]);
  });

  it("forbids interactive controls, tabIndex={0}, and nav/main landmarks in dedicated loading files", () => {
    const files = [
      ...new Set([
        ...collectRouteFiles("loading.tsx"),
        ...collectPublicComponentLoadings(),
        "components/project-context/ProjectContextLayout.tsx",
        "components/marketing/content/loading/primitives.tsx",
      ]),
    ];
    const violations = files.filter((relPath) => {
      const source = stripComments(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
      return /<\s*(?:a|button|input|select|textarea|nav|main|Button|Link)\b|\btabIndex\b/.test(source);
    });
    expect(violations).toEqual([]);
  });

  it("never nests role='status' inside aria-busy or aria-busy inside aria-hidden", () => {
    const targets = [
      ...new Set([
        ...collectRouteFiles("loading.tsx"),
        ...collectPublicComponentLoadings(),
        ...IN_PAGE_SKELETON_FILES,
        ...EXTRA_PULSE_AND_STATUS_FILES,
      ]),
    ];
    const violations = targets.flatMap((relPath) =>
      findAriaNestingViolations(relPath, fs.readFileSync(path.join(ROOT, relPath), "utf8")),
    );
    expect(violations).toEqual([]);
  });

  it("keeps pure-redirect route loading boundaries returning synchronous null unless explicitly documented", () => {
    const violations: string[] = [];
    let checkedRedirects = 0;

    for (const pageRel of collectRouteFiles("page.tsx")) {
      const dirRel = path.dirname(pageRel);
      if (PASSTHROUGH_PAGE_DIRS.has(dirRel) || DOCUMENTED_REDIRECT_BOUNDARY_DIRS.has(dirRel)) continue;
      const pageAst = inspectTsxAst(path.join(ROOT, pageRel), fs.readFileSync(path.join(ROOT, pageRel), "utf8"));
      if (!pageAst.callsRedirect || pageAst.hasJsx) continue;

      checkedRedirects++;
      const loadingPath = path.join(ROOT, dirRel, "loading.tsx");
      if (!fs.existsSync(loadingPath)) {
        violations.push(`${dirRel}: missing loading.tsx`);
        continue;
      }
      const loadingSource = fs.readFileSync(loadingPath, "utf8");
      const loadingAst = inspectTsxAst(loadingPath, loadingSource);
      if (loadingAst.hasAsyncDefault) violations.push(`${dirRel}: async redirect loading.tsx`);
      if (loadingAst.hasJsx || !/\breturn\s+null\s*;/.test(stripComments(loadingSource))) {
        violations.push(`${dirRel}: non-null redirect loading.tsx`);
      }
    }

    expect(checkedRedirects).toBeGreaterThanOrEqual(15);
    expect(violations).toEqual([]);
  });
});
