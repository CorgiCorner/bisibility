import type { AiResponseExecution } from "@/lib/ai-research/engines";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { NativeRequestGuard, PaidFenceHook } from "@/lib/metering/paid-attempt-types";
import type { RequestCostLimit } from "@/lib/provider-usage/request-cost-limit";
import type { ProviderCredential } from "@/lib/provider-usage/surface";
import type { ProviderRequestAttribution } from "@/lib/provider-usage/tag";
import type { ProviderCredentials } from "./types";
import type { ProviderUsageReceipt } from "./usage";

export type DeploymentExecutionInput = {
  beforeFence?: PaidFenceHook;
  beforeReserve?: NativeRequestGuard;
  /** Shared logical-call consent, applied to the frozen customer price before each dispatch. */
  costLimit?: RequestCostLimit;
  maxCostCents?: number;
  attribution: ProviderRequestAttribution;
  connectionId: string;
  credential?: ProviderCredential;
  estimatedCostCents: string;
  estimatedQuantity: string;
  /**
   * One read. The execution estimate above is the maximum and sizes the hold; each attempt
   * reserves this instead, so a second read does not ask for the whole check again.
   */
  attemptEstimate?: { costCents: string; quantity: string };
  operationKey: string;
  provider: string;
  /** Persisted identity of a live rank check, verified by private admission. */
  rankCheckId?: string;
  keywordId?: string;
  /** Trusted continuation principal, checked against its durable binding and current lease. */
  snapshotRequestId?: string;
  aiResponse?: AiResponseExecution;
};

export type DeploymentRankReservationInput = {
  connectionId: string;
  projectId: string;
  source: string;
  /** Existing unwrapped running check whose reservation this quote replaces. */
  rankCheckId?: string;
  items: readonly {
    keywordId: string;
    /** Provider cost of one read. The customer price is this read's price times `reads`. */
    estimatedCostCents: string;
    estimatedQuantity: string;
    reads?: number;
  }[];
};

export type DeploymentRankReservation = { prices: Record<string, string> };

export type DeploymentReservationClient = Prisma.TransactionClient;

export type DeploymentExecution = {
  classifyFailure?(error: unknown): Promise<unknown>;
  credentials: ProviderCredentials;
  readonly started: boolean;
  readonly costCents: number | null;
  /** Settled charge of the latest native request, separate from earlier successful pages. */
  readonly lastRequestCostCents?: number | null;
  readonly quantity: number | null;
  finish(): Promise<void>;
};

/** Neutral queued transport boundary; private builds attach a durable credit session. */
import type { ProviderRequest } from "@usagekit/providers";
export type QueuedDeploymentTask = {
  providerRequest?: ProviderRequest;
  correlationId: string;
  keywordId: string;
  tag: string;
  /** Exact quote from the trusted transport's persisted task plan. */
  meteringEstimate?: { costCents: string; quantity: string };
};
export type QueuedDeploymentReceipt = {
  correlationId: string;
  costCents: number | null;
  failed: boolean;
  providerRequestId?: string;
};
export type QueuedDeploymentExecution = {
  credentials: ProviderCredentials;
  begin(tasks: readonly QueuedDeploymentTask[]): Promise<void>;
  transportStarted(beforeFence?: PaidFenceHook): void | Promise<void>;
  record(receipts: readonly QueuedDeploymentReceipt[]): Promise<void>;
  abort(): Promise<void>;
  finish(): Promise<void>;
};
export type QueuedDeploymentRecovery = {
  /** Current original-account custody, rechecked before each GET, never a fresh paid admission. */
  assertRetrieval(): Promise<void>;
  credentials: ProviderCredentials;
  reconcile(): Promise<void>;
  bindReadyTask(taskId: string, tag: string, providerTaskId: string): Promise<void>;
  settleTask(taskId: string, receipt: ProviderUsageReceipt): Promise<number | null>;
  knownCost(taskId: string): Promise<number | null>;
  finish(): Promise<void>;
};
