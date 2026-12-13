import { captureHttpResponse } from "@/lib/providers/provider-response";
import type { ProviderCredentials } from "@/lib/providers/types";
import { ProviderUsagePersistenceError } from "@/lib/providers/usage";
import { dataForSeoAuthorization } from "./dataforseo-queued-authorization";
import type { RedirectMapping, RedirectTransport } from "./redirect-resolution";

const CONVERTER_URL = "https://api.dataforseo.com/v3/appendix/goto_url_converter";

export function dataForSeoRedirectTransport(
  credentials: ProviderCredentials,
  timeoutMs: number,
  signal?: AbortSignal,
): RedirectTransport {
  const captureResponse = credentials.captureResponse
    ? async (status: number, body: unknown, url?: string) => {
        try {
          await credentials.captureResponse?.(status, body, url);
        } catch (cause) {
          if (cause instanceof ProviderUsagePersistenceError) throw cause;
          throw new ProviderUsagePersistenceError({ cause, phase: "settlement" });
        }
      }
    : undefined;
  return async (urls) => {
    const startedAt = Date.now();
    try {
      const timeout = AbortSignal.timeout(timeoutMs);
      const response = await fetch(CONVERTER_URL, {
        method: "POST",
        headers: {
          Authorization: dataForSeoAuthorization(credentials),
          "Content-Type": "application/json",
        },
        body: JSON.stringify([{ goto_urls: urls }]),
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      await captureHttpResponse(response, captureResponse, CONVERTER_URL);
      if (!response.ok) throw new Error("Redirect conversion failed.");
      const data = (await response.json()) as {
        status_code?: number;
        tasks?: Array<{ status_code?: number; result?: RedirectMapping[] }>;
      };
      const task = data.tasks?.[0];
      if (
        data.status_code !== 20000 ||
        data.tasks?.length !== 1 ||
        task?.status_code !== 20000 ||
        !Array.isArray(task.result)
      ) {
        throw new Error("Redirect conversion returned an invalid response.");
      }
      return task.result;
    } catch (error) {
      if (!(error instanceof ProviderUsagePersistenceError)) {
        console.warn("[dataforseo-redirect] batch failed", {
          batchSize: urls.length,
          cause: error instanceof Error && error.cause ? String(error.cause) : undefined,
          durationMs: Date.now() - startedAt,
          error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        });
      }
      throw error;
    }
  };
}
