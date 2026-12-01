import { RESOLVE_POISONED_RESULTS_FIELD } from "@/lib/providers/serp/dataforseo-resolve-poisoned";
import { addQuantity, formatQuantity } from "@usagekit/core";
import { decimalQuantity, type ProviderModule } from "@usagekit/providers";

export const ORGANIC_LIVE_OPERATION = "serp.google.organic.live.advanced";
export const ORGANIC_POST_OPERATION = "serp.google.organic.task_post";
/** Price option of a task that asks the provider to restore poisoned organic results. */
export const RESOLVE_POISONED_OPTION = "resolvePoisoned";

const organic = new Set([ORGANIC_LIVE_OPERATION, ORGANIC_POST_OPERATION]);
const surchargeRule = {
  formula:
    "true adds one base page at the task's mode and priority, once per task whatever the depth; with search operators the page is multiplied like the rest, a conservative bound",
};

function singleTask(body: unknown): Record<string, unknown> | null {
  const task = Array.isArray(body) && body.length === 1 ? body[0] : null;
  return task && typeof task === "object" && !Array.isArray(task)
    ? (task as Record<string, unknown>)
    : null;
}

/** The provider rejects the field together with a Web-mode `udm` parameter. */
function requestsWebMode(searchParam: unknown) {
  if (typeof searchParam !== "string") return false;
  let decoded = searchParam;
  try {
    decoded = decodeURIComponent(searchParam.replace(/\+/g, " "));
  } catch {
    return true;
  }
  return /(?:^|[?&\s])udm=/iu.test(decoded) || /(?:^|[?&\s])udm=/iu.test(searchParam);
}

/**
 * Classifies `resolve_poisoned_results` on the two Google organic rank operations. The packaged
 * provider module treats a request field it does not list as unpriceable, so without this layer
 * every rank request carrying the field would be refused at admission. Everything else is
 * delegated unchanged.
 */
export function withResolvedOrganicPricing(base: ProviderModule): ProviderModule {
  return {
    descriptor: {
      ...base.descriptor,
      operations: base.descriptor.operations.map((operation) =>
        organic.has(operation.id) && operation.requestPricing
          ? {
              ...operation,
              optionKeys: [...(operation.optionKeys ?? []), RESOLVE_POISONED_OPTION],
              requestPricing: {
                ...operation.requestPricing,
                priceFields: {
                  ...operation.requestPricing.priceFields,
                  [RESOLVE_POISONED_RESULTS_FIELD]: surchargeRule,
                },
              },
            }
          : operation,
      ),
    },
    extractors: {
      ...base.extractors,
      options: (operation, request) => {
        const options = base.extractors.options(operation, request);
        if (!organic.has(operation.id)) return options;
        const task = singleTask(request.body);
        const flag = task?.[RESOLVE_POISONED_RESULTS_FIELD];
        if (flag === undefined) return options;
        // Only the literal the transport sends has a confirmed price.
        if (flag !== true || requestsWebMode(task?.search_param))
          return { ...options, pricingUnknown: "true" };
        return { ...options, [RESOLVE_POISONED_OPTION]: "true" };
      },
      estimate: (input) => {
        const quantities = base.extractors.estimate(input);
        if (
          !organic.has(input.operation.id) ||
          input.options[RESOLVE_POISONED_OPTION] !== "true" ||
          !quantities.length
        )
          return quantities;
        // One page of the same row: priority and operator count stay, depth and add-ons do not.
        const page = base.extractors
          .estimate({
            ...input,
            options: Object.fromEntries(
              Object.entries(input.options).filter(([key]) =>
                ["priority", "operatorCount"].includes(key),
              ),
            ),
          })
          .find((quantity) => quantity.unit === "cents");
        if (!page) return [];
        return quantities.map((quantity) =>
          quantity.unit === "cents"
            ? decimalQuantity(formatQuantity(addQuantity(quantity, page)), "cents")
            : quantity,
        );
      },
    },
  };
}
