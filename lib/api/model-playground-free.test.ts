import { ModelAdmissionRefusal } from "@/lib/model-playground/payment";
import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorFromUnknown } from "./error-mapper";
import type { ModelPlaygroundScope } from "./model-playground-service";

// Catalog discovery and launch over REST for an account without request access: the refusal reaches the caller as the shared
// 403 activation_required problem, never as a validation failure or a generic error.

const m = vi.hoisted(() => ({
  resolve: vi.fn(),
  preview: vi.fn(),
  launch: vi.fn(),
  quote: vi.fn(),
}));
vi.mock("./model-playground-runtime", () => ({
  apiModelPlaygroundRuntime: () => ({
    authorize: async () => ({ actorId: "actor", projectId: "project" }),
    resolve: m.resolve,
    db: { $transaction: async (work: (tx: unknown) => unknown) => work({}) },
  }),
}));
vi.mock("@/lib/model-playground/preview", () => ({ previewModelPlayground: m.preview }));
vi.mock("@/lib/model-playground/launch", () => ({ launchModelPlayground: m.launch }));
vi.mock("@/lib/model-playground/admission-storage", async (original) => ({
  ...(await original<typeof import("@/lib/model-playground/admission-storage")>()),
  readModelPaymentQuote: m.quote,
}));

import { serverModelPlaygroundService } from "./model-playground-server-service";

const scope = {
  actor: { id: "actor" },
  projectId: "project",
  projectPublicId: "prj_example",
} as unknown as ModelPlaygroundScope;
const catalogInput = { providerId: "openrouter", connectionId: "conn_aaaaaaaaaaaaaaaaaaaaaaaa" };
const refused = new ModelAdmissionRefusal("activation_required");
const activation = { reason: "activation_required" };

beforeEach(() => {
  vi.clearAllMocks();
  m.quote.mockResolvedValue({
    quote: { configHash: "a".repeat(64), context: { projectId: "project", actorId: "actor" } },
  });
});

describe("Model Playground REST for an account without request access", () => {
  it("refuses a catalog that needs a provider request with activation_required", async () => {
    m.resolve.mockRejectedValue(refused);
    const outcome = serverModelPlaygroundService.catalog(scope, catalogInput as never);
    await expect(outcome).rejects.toBeInstanceOf(OperationAccessDeniedError);
    await expect(outcome).rejects.toMatchObject(activation);
  });

  it("refuses a preview with activation_required", async () => {
    m.preview.mockRejectedValue(refused);
    await expect(serverModelPlaygroundService.preview(scope, {} as never)).rejects.toMatchObject(
      activation,
    );
  });

  it("refuses a run with activation_required", async () => {
    m.launch.mockResolvedValue({ kind: "activation_required", message: "x" });
    await expect(
      serverModelPlaygroundService.create(
        scope,
        {
          version: 1,
          quoteId: crypto.randomUUID(),
          consent: "non_guaranteed_estimate_v1",
        } as never,
        "key-1",
      ),
    ).rejects.toMatchObject(activation);
  });

  it("keeps other admission refusals as validation failures", async () => {
    m.resolve.mockRejectedValue(new ModelAdmissionRefusal("catalog_changed"));
    await expect(
      serverModelPlaygroundService.catalog(scope, catalogInput as never),
    ).resolves.toEqual({ kind: "validation_failed" });
  });

  it("maps the refusal to the shared 403 problem with the activation copy", async () => {
    m.resolve.mockRejectedValue(refused);
    const error = await serverModelPlaygroundService
      .catalog(scope, catalogInput as never)
      .catch((value: unknown) => value);
    const response = errorFromUnknown(
      error,
      new Headers(),
      new URL("https://api.example.com/api/v1/projects/prj_example/model-playground/catalog"),
    );
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      code: "activation_required",
      detail: "Activate a paid plan to run this action.",
    });
  });
});
