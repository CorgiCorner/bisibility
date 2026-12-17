import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import type { LookupFunction } from "node:net";
import {
  resolveAllowedWebhookAddresses,
  type WebhookResolvedAddress,
} from "@/lib/alerts/webhook-guard";
import {
  Agent,
  type Dispatcher,
  type Response as UndiciResponse,
  fetch as undiciFetch,
} from "undici";
import { auditRedirectUrl } from "./target";

export const MAX_PAGE_BYTES = 524_288;
export const MAX_REQUESTS = 20;
export const MAX_DURATION_MS = 15_000;
export type AuditRequestPermit = {
  beforeSend?: () => Promise<void>;
  cooldown: (retryAfterMs: number) => Promise<void>;
  release: () => Promise<void>;
};
export type AuditTransport = {
  fetch?: typeof fetch;
  resolveHost?: (hostname: string) => Promise<WebhookResolvedAddress[]>;
  now?: () => number;
  reserveRequest?: (input: {
    url: URL;
    deadline: number;
    signal: AbortSignal;
  }) => Promise<AuditRequestPermit>;
};
export type CrawlBudget = {
  deadline: number;
  requests: number;
  pageRequests?: number;
  origin: string;
  signal: AbortSignal;
  maxRequests?: number;
  disallowed?: (url: URL) => boolean | Promise<boolean>;
  hasLease?: () => Promise<boolean>;
};

export class AuditRobotsDisallowedError extends Error {
  constructor(readonly url: string) {
    super("Crawl skipped because robots.txt disallows this URL.");
    this.name = "AuditRobotsDisallowedError";
  }
}

export class AuditOriginDeferredError extends Error {
  constructor(readonly stopReason?: "origin_throttled" | "unverified_origin_window") {
    super("The site audit origin is temporarily unavailable for another request.");
    this.name = "AuditOriginDeferredError";
  }
}

function pinnedAgent(vetted: WebhookResolvedAddress[]) {
  const addresses: LookupAddress[] = vetted.map(({ address, family }) => ({
    address,
    family: family === 6 || address.includes(":") ? 6 : 4,
  }));
  const pinned: LookupFunction = (_hostname, options, callback) => {
    if (options.all) {
      (callback as (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void)(
        null,
        addresses,
      );
    } else {
      (callback as (error: NodeJS.ErrnoException | null, address: string, family: number) => void)(
        null,
        addresses[0].address,
        addresses[0].family,
      );
    }
  };
  return new Agent({ connect: { lookup: pinned } });
}

async function readBody(response: Response | UndiciResponse) {
  if (Number(response.headers.get("content-length")) > MAX_PAGE_BYTES) {
    await response.body?.cancel();
    throw new Error("Page exceeds the 512 KiB audit limit.");
  }
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > MAX_PAGE_BYTES) throw new Error("Page exceeds the 512 KiB audit limit.");
      chunks.push(next.value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function retryDelay(header: string | null, now: number) {
  const value = header?.trim();
  if (!value) return 1000;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - now) : 1000;
}

export async function waitForAuditRetry(ms: number, signal: AbortSignal) {
  if (!ms) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(new Error("Audit time limit reached."));
    }
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

async function createPinnedAuditAgent(url: URL, signal: AbortSignal, transport: AuditTransport) {
  const resolveHost =
    transport.resolveHost ??
    ((hostname: string) => lookup(hostname, { all: true, verbatim: true }));
  let rejectAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(new Error("Audit time limit reached."));
    signal.addEventListener("abort", rejectAbort, { once: true });
    if (signal.aborted) rejectAbort();
  });
  try {
    const vetted = await Promise.race([
      resolveAllowedWebhookAddresses(url.href, { allowPrivateNetwork: false, resolveHost }),
      aborted,
    ]);
    if (!vetted.length) throw new Error("Project domain has no public DNS addresses.");
    return pinnedAgent(vetted);
  } finally {
    if (rejectAbort) signal.removeEventListener("abort", rejectAbort);
  }
}

export async function fetchAuditPage(
  url: URL,
  budget: CrawlBudget,
  transport: AuditTransport = {},
  policy: { checkRobots?: boolean } = {},
) {
  const now = transport.now ?? Date.now;
  const started = now();
  let current = url;
  let initialStatus: number | null = null;
  const redirectChain: string[] = [];
  let hop = 0;
  let retries = 0;
  let pacingWaitMs = 0;
  let delayBeforeHopMs = 0;
  while (hop <= 3) {
    if (delayBeforeHopMs) {
      const beforeDelay = now();
      await waitForAuditRetry(delayBeforeHopMs, budget.signal);
      pacingWaitMs += now() - beforeDelay;
      delayBeforeHopMs = 0;
    }
    if (policy.checkRobots !== false && (await budget.disallowed?.(current)))
      throw new AuditRobotsDisallowedError(current.href);
    if (now() >= budget.deadline || budget.signal.aborted)
      throw new Error("Audit time limit reached.");
    if (budget.requests >= (budget.maxRequests ?? MAX_REQUESTS))
      throw new Error("Audit request limit reached.");
    const beforePermit = now();
    const permit = await transport.reserveRequest?.({
      url: current,
      deadline: budget.deadline,
      signal: budget.signal,
    });
    if (permit) pacingWaitMs += Math.max(0, now() - beforePermit);
    let dispatcher: Dispatcher | undefined;
    try {
      if (budget.signal.aborted || now() >= budget.deadline)
        throw new Error("Audit time limit reached.");
      // The timeout covers DNS and the pinned request after the pacing slot is available.
      const signal = AbortSignal.any([
        budget.signal,
        AbortSignal.timeout(Math.min(4000, Math.max(1, budget.deadline - now()))),
      ]);
      dispatcher = await createPinnedAuditAgent(current, signal, transport);
      if (budget.hasLease && !(await budget.hasLease()))
        throw new Error("Site audit lease expired.");
      signal.throwIfAborted();
      await permit?.beforeSend?.();
      signal.throwIfAborted();
      budget.requests++;
      if (policy.checkRobots !== false && budget.pageRequests !== undefined) budget.pageRequests++;
      // Node's bundled fetch and the installed Agent can use different dispatcher protocols.
      const request = transport.fetch ?? undiciFetch;
      const options = {
        dispatcher,
        redirect: "manual" as const,
        signal,
        headers: { "User-Agent": "BisibilitySiteAudit/1.0", Accept: "text/html,text/plain;q=0.5" },
      };
      const response = await request(current, options);
      if (hop === 0 && initialStatus === null) initialStatus = response.status;
      const retryAfter = response.headers.get("retry-after");
      const redirect = [301, 302, 303, 307, 308].includes(response.status);
      const retryAfterMs =
        response.status === 429 || ((redirect || response.status === 503) && retryAfter)
          ? retryDelay(retryAfter, now())
          : 0;
      if (retryAfterMs > 0) await permit?.cooldown(retryAfterMs);
      if (
        response.status === 429 &&
        retries === 0 &&
        budget.requests < (budget.maxRequests ?? MAX_REQUESTS) &&
        retryAfterMs < budget.deadline - now()
      ) {
        await response.body?.cancel();
        retries++;
        if (!permit) await waitForAuditRetry(retryAfterMs, budget.signal);
        continue;
      }
      if (redirect) {
        await response.body?.cancel();
        const next = auditRedirectUrl(
          response.headers.get("location") ?? "",
          current,
          budget.origin,
        );
        if (!next || !response.headers.get("location"))
          throw new Error("Redirect outside the project origin is blocked.");
        if (retryAfterMs >= budget.deadline - now())
          throw new AuditOriginDeferredError("origin_throttled");
        if (!permit || next.origin !== current.origin) delayBeforeHopMs = retryAfterMs;
        if (redirectChain.length < 5) redirectChain.push(next.href);
        current = next;
        hop++;
        continue;
      }
      const html = await readBody(response);
      const httpToHttps =
        hop > 0 &&
        url.protocol === "http:" &&
        current.protocol === "https:" &&
        url.host === current.host;
      return {
        html,
        url: current.href,
        status: response.status,
        initialStatus: initialStatus ?? response.status,
        redirectHops: hop,
        redirectChain,
        httpToHttps,
        headers: new Headers([...response.headers]),
        responseTimeMs: Math.max(0, now() - started - pacingWaitMs),
      };
    } finally {
      try {
        await dispatcher?.close();
      } finally {
        await permit?.release();
      }
    }
  }
  throw new Error("Page exceeds the three-redirect audit limit.");
}
