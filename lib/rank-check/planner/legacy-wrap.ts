import "server-only";
import { createHash } from "node:crypto";
import { pagesPerCheck } from "@/lib/cost-estimate/estimate";
import { makePublicId } from "@/lib/db/public-id";
import type { Prisma } from "@/lib/generated/prisma/client";
import { captureDefinitionItemIntent } from "@/lib/measurement-definitions/worker-intent";
import { LIST_PROVIDER_RATE_CONTEXT } from "@/lib/provider-rates/resolver";
import {
  deploymentRankUsesNativeUnits,
  hostedRankCheckEstimatedCostCents,
  quoteDeploymentRankReservations,
} from "@/lib/providers/execution-extension";
import { exactExecutionEstimate } from "@/lib/providers/execution-extension-estimate";
import { estimatedRankCheckCostCents } from "@/lib/rank-check/default-cost";
import {
  providerAllocationReservation,
  reserveProviderAllocation,
} from "@/lib/rank-check/runs/launch-preflight";
import { rankCheckMaxReads } from "@/lib/rank-check/second-read";
import type { SerpDepth } from "@/lib/serp/constants";

export async function wrapLegacyRankCheck(
  tx: Prisma.TransactionClient,
  input: { keywordId: string },
  rankCheckId: string,
  reservation: {
    allocationConnection: { id: string; provider: string; credentialSource?: string } | null;
    depth: SerpDepth;
    estimatedCostCents: number | null;
    keywordPublicId: string;
    projectId: string;
  },
  startedAt: Date,
) {
  const allocationReservation = reservation.allocationConnection?.id
    ? providerAllocationReservation(
        reservation.allocationConnection.id,
        pagesPerCheck(reservation.depth),
      )
    : {};
  if (
    reservation.allocationConnection &&
    reservation.allocationConnection.credentialSource !== "hosted"
  ) {
    await reserveProviderAllocation(tx, {
      connection: reservation.allocationConnection,
      estimatedCostCents: reservation.estimatedCostCents ?? 0,
      estimatedUsageQuantity: pagesPerCheck(reservation.depth),
      now: startedAt,
      projectId: reservation.projectId,
      surface: "app",
    });
  }
  const project =
    reservation.allocationConnection?.credentialSource === "hosted"
      ? await tx.project.findUnique({
          where: { id: reservation.projectId },
          select: { restoreAlteredSerpResults: true },
        })
      : null;
  const rankQuote =
    reservation.allocationConnection?.credentialSource === "hosted"
      ? await quoteDeploymentRankReservations(tx, {
          connectionId: reservation.allocationConnection.id,
          projectId: reservation.projectId,
          rankCheckId,
          source: "app",
          items: [
            {
              keywordId: input.keywordId,
              estimatedCostCents: exactExecutionEstimate(
                reservation.allocationConnection.provider === "serpapi"
                  ? await hostedRankCheckEstimatedCostCents(
                      reservation.allocationConnection.provider,
                      reservation.depth,
                    )
                  : estimatedRankCheckCostCents(
                      reservation.allocationConnection.provider,
                      reservation.depth,
                      null,
                      LIST_PROVIDER_RATE_CONTEXT,
                      { restoreAlteredSerpResults: project?.restoreAlteredSerpResults },
                    ),
                4,
              ),
              estimatedQuantity: (await deploymentRankUsesNativeUnits(
                reservation.allocationConnection.provider,
              ))
                ? String(pagesPerCheck(reservation.depth))
                : "1.000000",
              reads: rankCheckMaxReads({
                provider: reservation.allocationConnection.provider,
                hosted: true,
                restoreAlteredSerpResults: project?.restoreAlteredSerpResults,
              }),
            },
          ],
        })
      : null;
  if (reservation.allocationConnection?.credentialSource === "hosted" && !rankQuote) {
    throw new Error("Hosted run reservation unavailable.");
  }
  const definitionIntent = await captureDefinitionItemIntent(
    tx,
    reservation.projectId,
    input.keywordId,
    reservation.depth,
  );
  const item = {
    definitionIntent,
    estimatedCostCents:
      reservation.estimatedCostCents === null ? null : Math.ceil(reservation.estimatedCostCents),
    keywordId: input.keywordId,
    rankCheckId,
    startedAt,
    status: "running" as const,
  };
  const run = await tx.rankCheckRun.create({
    data: {
      estimatedCostCents: Math.ceil(reservation.estimatedCostCents ?? 0),
      items: { create: item },
      keywordCount: 1,
      projectId: reservation.projectId,
      publicId: makePublicId("rcr"),
      requestedCount: 1,
      selectionHash: createHash("sha256").update(input.keywordId).digest("hex"),
      selectionKind: "legacy_schedule",
      selectionSpec: {
        kind: "legacy_schedule",
        keywordId: reservation.keywordPublicId,
        v: 1,
        ...allocationReservation,
        ...(rankQuote
          ? {
              providerConnectionId: reservation.allocationConnection?.id,
              rankReservationPrices: rankQuote.prices,
            }
          : {}),
      },
      startedAt,
      status: "running",
      targetCount: 1,
      totalCount: 1,
      trigger: "scheduled",
    },
    select: { id: true },
  });
  await tx.rankCheck.update({ data: { runId: run.id }, where: { id: rankCheckId } });
}
