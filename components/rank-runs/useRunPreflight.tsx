"use client";

import { launchRankCheckRunAction } from "@/lib/actions/rank-check-run-launch";
import type { PreviewRankCheckRunActionInput } from "@/lib/actions/rank-check-run-preview-result";
import { marketManualRunSelection } from "@/lib/markets/manual-run-selection";
import type { KeywordRow } from "@/lib/queries/keywords";
import type { RankCheckRunPreview } from "@/lib/rank-check/runs/preview";
import type { RunSelectionSpec } from "@/lib/rank-check/runs/selection";
import { projectRunsPath } from "@/lib/routing/project-runs-path";
import { DEFAULT_SERP_DEPTH, type SerpDepth } from "@/lib/serp/constants";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { PreflightDialog, type PreflightDialogProps } from "./PreflightDialog";
import type { CancelOverlappingRunAction } from "./PreflightOverlapNotice";
import type { PreflightProvider, PreflightScope } from "./preflight-presentation";

type PreviewEnvelope = { data: RankCheckRunPreview };

type PreflightRequest = {
  depth: SerpDepth;
  title?: string;
  rows?: readonly KeywordRow[];
  market?: string;
  spec: RunSelectionSpec;
};

type ActivePreflight = PreflightRequest & { preview: RankCheckRunPreview };

type UseRunPreflightOptions = {
  onStarted?: PreflightDialogProps["onStarted"];
  projectId: string;
  providerId?: string | null;
};

function preflightProjectId(projectId: string): PreviewRankCheckRunActionInput["projectId"] {
  return projectId as PreviewRankCheckRunActionInput["projectId"];
}

function providerLabel(id: string) {
  if (id === "dataforseo") return "DataForSEO";
  if (id === "serpapi") return "SerpApi";
  return id;
}

function providers(
  providerId: string | null | undefined,
  t: ReturnType<typeof useTranslations<"shared.rankPreflight">>,
): readonly PreflightProvider[] {
  if (!providerId) return [];
  return [
    {
      id: providerId,
      label: providerLabel(providerId),
      tooltip: t("configuredProvider", { provider: providerLabel(providerId) }),
    },
  ];
}

export function manualPreflightDepth(
  rows: readonly KeywordRow[],
  override: SerpDepth | undefined,
  projectDepth: SerpDepth | undefined,
) {
  const depths = new Set(rows.map((row) => row.schedule.serp_depth ?? row.projectSerpDepth));
  return (
    override ??
    (depths.size === 1 ? depths.values().next().value : projectDepth) ??
    DEFAULT_SERP_DEPTH
  );
}

export class RankRunPreviewError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly detailCode: string | null;
  readonly detail: string | null;

  constructor(options: {
    status: number;
    code?: string | null;
    detailCode?: string | null;
    detail?: string | null;
  }) {
    super("rank_run_preview_failed");
    this.name = "RankRunPreviewError";
    this.status = options.status;
    this.code = options.code ?? null;
    this.detailCode = options.detailCode ?? null;
    this.detail = options.detail ?? null;
  }
}

function problemTypeCode(typeValue: unknown): string | null {
  if (typeof typeValue !== "string") return null;
  const marker = "/problems/";
  const idx = typeValue.lastIndexOf(marker);
  if (idx < 0) return null;
  const slug = typeValue.slice(idx + marker.length).trim();
  return slug ? slug.replaceAll("-", "_") : null;
}

export async function previewRankCheckRunFromApp(
  input: PreviewRankCheckRunActionInput,
): Promise<RankCheckRunPreview> {
  const response = await fetch("/api/rank-check-runs/preview", {
    // This dialog only starts manual runs, so it asks for the manual overlap rule.
    body: JSON.stringify({ ...input, trigger: "manual" }),
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body =
      payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
    const errors =
      body?.errors && typeof body.errors === "object"
        ? (body.errors as Record<string, unknown>)
        : null;
    const details =
      body?.details && typeof body.details === "object"
        ? (body.details as Record<string, unknown>)
        : null;
    throw new RankRunPreviewError({
      status: response.status,
      code: typeof body?.code === "string" ? body.code : problemTypeCode(body?.type),
      detailCode:
        typeof errors?.code === "string"
          ? errors.code
          : typeof details?.code === "string"
            ? details.code
            : null,
      detail: typeof body?.detail === "string" ? body.detail : null,
    });
  }
  if (!payload || typeof payload !== "object" || !("data" in payload)) {
    throw new Error("rank_run_preview_failed");
  }
  return (payload as PreviewEnvelope).data;
}

/** Planned occurrences are skipped once; queued and blocked runs use the run cancel command. */
export const cancelOverlappingRunFromApp: CancelOverlappingRunAction = async (input) => {
  const action = input.status === "planned" ? "skip" : "cancel";
  const response = await fetch(`/api/rank-check-runs/${input.runId}/${action}`, {
    body: JSON.stringify({ projectId: input.projectId }),
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  if (!response.ok) throw new Error("rank_run_cancel_failed");
};

export function useRunPreflight({
  projectId,
  providerId,
  onStarted,
}: Readonly<UseRunPreflightOptions>) {
  const t = useTranslations("shared.rankPreflight");
  const router = useRouter();
  const [active, setActive] = useState<ActivePreflight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const requesting = useRef(false);

  function preflightScope(request: PreflightRequest, preview: RankCheckRunPreview): PreflightScope {
    const rows = request.rows ?? [];
    const markets = [...new Set(rows.map((row) => row.location.displayName))];
    const market =
      request.market ??
      (markets.length === 1 ? (markets[0] ?? "-") : t("markets", { count: markets.length }));
    return {
      description: request.market ? t("marketDescription") : t("scopeDescription"),
      equation: t("runCounts", { keywords: preview.keywordCount, targets: preview.targetCount }),
      startLabel: t("startRun"),
      subtitle: t("scopeSubtitle"),
      title:
        request.title ??
        (request.market
          ? t("scopeMarket", { market })
          : rows.length === 1
            ? t("scopeOne", { keyword: rows[0]?.keyword ?? "-", market })
            : t("scopeMany", { count: preview.keywordCount, market })),
    };
  }

  async function request(request: PreflightRequest) {
    if (requesting.current) return;
    requesting.current = true;
    setError(null);
    setOpening(true);
    try {
      const preview = await previewRankCheckRunFromApp({
        depth: request.depth,
        projectId: preflightProjectId(projectId),
        providerId: providerId ?? undefined,
        spec: request.spec,
      });
      setActive({ ...request, preview });
    } catch {
      setError(t("couldNotLoad"));
    } finally {
      requesting.current = false;
      setOpening(false);
    }
  }

  const dialog = (
    <>
      {error ? (
        <p className="m-0 text-[12px] text-red-text" role="alert">
          {error}
        </p>
      ) : null}
      {active ? (
        <PreflightDialog
          budgetHref={`/app/${projectId}/usage?budget=edit`}
          cancelRunAction={cancelOverlappingRunFromApp}
          duplicateRunHref={projectRunsPath(projectId)}
          initialDepth={active.depth}
          initialPreview={active.preview}
          initialProviderId={providerId ?? undefined}
          integrationsHref={`/app/${projectId}/providers`}
          launchAction={launchRankCheckRunAction}
          onClose={() => setActive(null)}
          onStarted={(result) => {
            onStarted?.(result);
            router.refresh();
          }}
          open
          projectId={preflightProjectId(projectId)}
          previewAction={previewRankCheckRunFromApp}
          providers={providers(providerId, t)}
          scope={(preview) => preflightScope(active, preview)}
          spec={active.spec}
        />
      ) : null}
    </>
  );

  function requestMarket(
    market: { canonicalKey: string; label: string },
    depth: SerpDepth = DEFAULT_SERP_DEPTH,
  ) {
    return request({
      depth,
      market: market.label,
      spec: marketManualRunSelection(market.canonicalKey),
    });
  }

  function requestRows(rows: readonly KeywordRow[], depth?: SerpDepth, projectDepth?: SerpDepth) {
    const first = rows[0];
    if (!first) return;
    const spec: RunSelectionSpec =
      rows.length === 1
        ? { kind: "single", keywordId: first.id as `kw_${string}`, v: 1 }
        : { kind: "selected", keywordIds: rows.map((row) => row.id as `kw_${string}`), v: 1 };
    return request({ depth: manualPreflightDepth(rows, depth, projectDepth), rows, spec });
  }

  return { dialog, opening, request, requestMarket, requestRows };
}
