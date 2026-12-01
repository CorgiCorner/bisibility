import type { ProviderRequestAttribution } from "@/lib/provider-usage/tag";
import { captureHttpResponse } from "@/lib/providers/provider-response";
import type { ProviderCredentials, SerpDevice } from "@/lib/providers/types";
import type { DataForSeoQueuePriority } from "@/lib/rank-check/queued-config";
import { QUEUED_RESULT_GET_TIMEOUT_MS } from "@/lib/rank-check/queued-timeouts";
import type { SerpDepth } from "@/lib/serp/constants";
import type { SerpRankLocation } from "@/lib/serp/location";
import type { PricedRequest, ProviderRequest } from "@usagekit/providers";
import {
  DataForSeoError,
  dataForSeoSubmissionRejection,
  redactedMessage,
  safeDataForSeoStatusMessage,
} from "./dataforseo-errors";
import { dataForSeoResponseCostCents } from "./dataforseo-payload";
import { pricedTasksetBody } from "./dataforseo-priced-taskset";
import { dataForSeoAuthorization } from "./dataforseo-queued-authorization";
import { queuedRankTaskPayload } from "./dataforseo-queued-payload";
import {
  queuedAccountFailureCodes,
  queuedResponseCostCents,
} from "./dataforseo-queued-response-facts";

const TASK_POST_URL = "https://api.dataforseo.com/v3/serp/google/organic/task_post";
const TASKS_READY_URL = "https://api.dataforseo.com/v3/serp/google/organic/tasks_ready";
const TASK_GET_URL = "https://api.dataforseo.com/v3/serp/google/organic/task_get/advanced";
const TASK_POST_TIMEOUT_MS = 30_000;
const CREATED_STATUS = 20100;
export type DataForSeoQueuedTaskInput = {
  attribution: ProviderRequestAttribution;
  correlationId: string;
  depth: SerpDepth;
  device: SerpDevice;
  domain: string;
  keyword: string;
  location: SerpRankLocation;
  stopOnMatch: boolean;
  /** False omits `resolve_poisoned_results`. Absent keeps the project default of on. */
  restoreAlteredSerpResults?: boolean;
  tag?: string;
};

type TaskResponse = {
  cost?: number;
  data?: { tag?: string };
  id?: string;
  result?: Array<{ id?: string; items?: unknown[]; tag?: string }>;
  status_code?: number;
  status_message?: string;
};

type TaskPostResponse = {
  status_code?: number;
  status_message?: string;
  tasks?: TaskResponse[];
};
export class DataForSeoAmbiguousSubmissionError extends Error {
  constructor(
    message: string,
    options?: ErrorOptions,
    readonly httpStatus?: number,
  ) {
    super(message, options);
    this.name = "DataForSeoAmbiguousSubmissionError";
  }
}
export function legacyDataForSeoQueuedTaskTag(correlationId: string) {
  return `bisibility:rank:${correlationId}`.slice(0, 255);
}

/** @deprecated Only for resolving submissions created before provider usage tags. */
export const dataForSeoQueuedTaskTag = legacyDataForSeoQueuedTaskTag;

export { dataForSeoAuthorization } from "./dataforseo-queued-authorization";

async function postTasks(
  credentials: ProviderCredentials,
  body: readonly unknown[],
  pricedRequests?: readonly PricedRequest[],
): Promise<TaskPostResponse> {
  const payload = pricedRequests ? pricedTasksetBody(pricedRequests, body) : body;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TASK_POST_TIMEOUT_MS);
  try {
    const response = await fetch(TASK_POST_URL, {
      body: JSON.stringify(payload),
      headers: {
        Authorization: dataForSeoAuthorization(credentials),
        "Content-Type": "application/json",
      },
      method: "POST",
      redirect: "error",
      signal: controller.signal,
    });
    await captureHttpResponse(response, credentials.captureResponse, TASK_POST_URL);
    if (response.status >= 500) {
      throw new DataForSeoAmbiguousSubmissionError(
        `DataForSEO task submission returned HTTP ${response.status}; acceptance is unknown.`,
        undefined,
        response.status,
      );
    }
    const data = (await response.json().catch(() => null)) as TaskPostResponse | null;
    if (!response.ok) throw dataForSeoSubmissionRejection(response.status, data, credentials);
    if (!data) {
      throw new DataForSeoAmbiguousSubmissionError(
        `DataForSEO task submission returned an unreadable HTTP ${response.status} body; acceptance is unknown.`,
        undefined,
        response.status,
      );
    }
    return data;
  } catch (error) {
    if (error instanceof DataForSeoError || error instanceof DataForSeoAmbiguousSubmissionError) {
      throw error;
    }
    throw new DataForSeoAmbiguousSubmissionError(
      "DataForSEO task submission response was not received; acceptance is unknown.",
      { cause: error },
    );
  } finally {
    clearTimeout(timeout);
  }
}

export function assertQueuedTaskBatchSize(count: number) {
  if (count === 0 || count > 100) {
    throw new Error("DataForSEO queued submissions require between 1 and at most 100 tasks.");
  }
}

export type DataForSeoQueuedSubmissionResult = {
  accepted: Array<{
    correlationId: string;
    costCents: number | null;
    providerTaskId: string;
    tag: string;
  }>;
  failed: Array<{ correlationId: string; costCents: number | null; message: string }>;
  unknown: Array<{ correlationId: string; message: string }>;
  /** Envelope status when DataForSEO answered with something other than success. */
  envelope?: { statusCode?: number; statusMessage?: string };
  accountFailureCodes?: number[];
};

type QueuedSubmissionInput = {
  credentials: ProviderCredentials;
  priority: DataForSeoQueuePriority;
  tasks: DataForSeoQueuedTaskInput[];
};

export function prepareDataForSeoQueuedTasks(input: QueuedSubmissionInput) {
  const snapshot = {
    credentials: { login: input.credentials.login, password: input.credentials.password },
    priority: input.priority,
    tasks: structuredClone(input.tasks),
  };
  assertQueuedTaskBatchSize(snapshot.tasks.length);
  dataForSeoAuthorization(snapshot.credentials);
  const payloads = snapshot.tasks.map((task) => queuedRankTaskPayload(task, snapshot.priority));
  const requests: ProviderRequest[] = payloads.map((payload) => ({
    method: "POST",
    url: TASK_POST_URL,
    headers: { "Content-Type": "application/json" },
    body: structuredClone([payload]),
  }));
  return {
    requests,
    submit: (pricedRequests?: readonly PricedRequest[]) =>
      submitPreparedTasks(snapshot, payloads, pricedRequests),
  };
}

export async function submitDataForSeoQueuedTasks(input: QueuedSubmissionInput) {
  return prepareDataForSeoQueuedTasks(input).submit();
}

async function submitPreparedTasks(
  input: QueuedSubmissionInput,
  payloads: readonly unknown[],
  pricedRequests?: readonly PricedRequest[],
): Promise<DataForSeoQueuedSubmissionResult> {
  assertQueuedTaskBatchSize(input.tasks.length);
  const byTag = new Map(input.tasks.map((task) => [task.attribution.tag, task.correlationId]));
  const data = await postTasks(input.credentials, payloads, pricedRequests);
  const accepted: DataForSeoQueuedSubmissionResult["accepted"] = [];
  const failed: DataForSeoQueuedSubmissionResult["failed"] = [];
  const unknown: DataForSeoQueuedSubmissionResult["unknown"] = [];
  for (const task of data.tasks ?? []) {
    const tag = task.data?.tag;
    const correlationId = tag ? byTag.get(tag) : undefined;
    if (!tag || !correlationId) continue;
    if (task.status_code === CREATED_STATUS && task.id) {
      accepted.push({
        correlationId,
        costCents: queuedResponseCostCents(task.cost),
        providerTaskId: task.id,
        tag,
      });
    } else {
      failed.push({
        correlationId,
        costCents: queuedResponseCostCents(task.cost),
        message: task.status_message ?? "DataForSEO rejected the queued task.",
      });
    }
  }
  const accounted = new Set([...accepted, ...failed].map((task) => task.correlationId));
  const statusMessage = safeDataForSeoStatusMessage(data.status_message, input.credentials);
  const envelope =
    typeof data.status_code === "number" && data.status_code !== 20000
      ? { statusCode: data.status_code, ...(statusMessage ? { statusMessage } : {}) }
      : undefined;
  const cause = envelope ? ` (status ${envelope.statusCode}: ${statusMessage ?? "none"})` : "";
  for (const task of input.tasks) {
    if (!accounted.has(task.correlationId)) {
      unknown.push({
        correlationId: task.correlationId,
        message: `DataForSEO did not return a task result for this correlation${cause}.`,
      });
    }
  }
  const accountFailureCodes = queuedAccountFailureCodes([
    data.status_code,
    ...(data.tasks ?? []).map((task) => task.status_code),
  ]);
  return {
    accepted,
    failed,
    unknown,
    ...(envelope ? { envelope } : {}),
    ...(accountFailureCodes.length ? { accountFailureCodes } : {}),
  };
}

type QueuedGetOptions = {
  signal?: AbortSignal;
};

async function getEnvelope(
  url: string,
  credentials: ProviderCredentials,
  options: QueuedGetOptions = {},
) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new Error("DataForSEO queued GET exceeded its local deadline.")),
    QUEUED_RESULT_GET_TIMEOUT_MS,
  );
  const signal = options.signal
    ? AbortSignal.any([options.signal, controller.signal])
    : controller.signal;
  try {
    const response = await fetch(url, {
      headers: {
        Authorization: dataForSeoAuthorization(credentials),
        "Content-Type": "application/json",
      },
      signal,
    });
    const data = (await response.json()) as TaskPostResponse;
    await credentials.captureResponse?.(response.status, data, url);
    if (!response.ok || data.status_code !== 20000) {
      throw new DataForSeoError(
        redactedMessage(
          data.status_message ?? `DataForSEO request failed with HTTP ${response.status}.`,
          credentials,
        ),
        response.status === 429 || response.status >= 500,
        response.status,
        dataForSeoResponseCostCents(data),
        {
          // The envelope code is how an HTTP 200 answer reports an account or lookup refusal.
          statusCode: typeof data.status_code === "number" ? data.status_code : undefined,
          statusMessage: safeDataForSeoStatusMessage(data.status_message, credentials),
        },
      );
    }
    return data;
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason ?? error;
    if (error instanceof DataForSeoError) throw error;
    throw new DataForSeoError("DataForSEO queued result request failed.", true, undefined, null);
  } finally {
    clearTimeout(timeout);
  }
}

export async function readyDataForSeoQueuedTasks(
  credentials: ProviderCredentials,
  expectedTags: ReadonlySet<string>,
  options: QueuedGetOptions = {},
) {
  const data = await getEnvelope(TASKS_READY_URL, credentials, options);
  return (data.tasks ?? []).flatMap((task) =>
    (task.result ?? []).flatMap((result) =>
      result.id && result.tag && expectedTags.has(result.tag)
        ? [{ providerTaskId: result.id, tag: result.tag }]
        : [],
    ),
  );
}

export async function fetchDataForSeoQueuedResult(
  credentials: ProviderCredentials,
  providerTaskId: string,
  options: QueuedGetOptions = {},
) {
  return getEnvelope(`${TASK_GET_URL}/${encodeURIComponent(providerTaskId)}`, credentials, options);
}
