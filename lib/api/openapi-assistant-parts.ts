import { ASSISTANT_EFFORTS } from "@/lib/assistant/effort";
import {
  ASSISTANT_ERROR_CODES,
  ASSISTANT_PROVIDERS,
  RUN_FUNDING_MODES,
} from "@/lib/assistant/wire";
import { closedEnum, openEnum, sdkName, usdCents } from "./openapi-sdk-schema";

/** Small building blocks of the assistant's OpenAPI schemas. */
export const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
export const string = { type: "string" };
export const nullableString = { type: ["string", "null"] };
export const integer = { type: "integer" };
export const boolean = { type: "boolean" };
export const time = { format: "date-time", type: "string" };
export const nullableTime = { format: "date-time", type: ["string", "null"] };
export const nullableCents = { type: ["integer", "null"], ...usdCents };
/** A cost, which may be a fraction of a cent. Limits people set are whole cents. */
export const cost = { type: "number", ...usdCents };
export const nullableCost = { type: ["number", "null"], ...usdCents };
export const opaqueId = { maxLength: 64, minLength: 1, type: "string" };
export const list = (items: object) => ({ items, type: "array" });
export const value = (values: readonly string[], name: string) => ({
  enum: [...values],
  type: "string",
  ...openEnum(name),
});
export const choice = (values: readonly string[], name: string) => ({
  enum: [...values],
  type: "string",
  ...closedEnum(name),
});
export const nullable = (schema: object) => ({ anyOf: [schema, { type: "null" }] });

export type Properties = Record<string, object>;
/** Every property of a response is always present; absence is expressed as null. */
export const object = (properties: Properties, optional: readonly string[] = []) => ({
  properties,
  required: Object.keys(properties).filter((name) => !optional.includes(name)),
  type: "object",
});
export const named = (name: string, properties: Properties, optional: readonly string[] = []) => ({
  ...object(properties, optional),
  ...sdkName(name),
});

export const provider = value(ASSISTANT_PROVIDERS, "AssistantProvider");
export const reason = {
  enum: [...ASSISTANT_ERROR_CODES, null],
  type: ["string", "null"],
  ...openEnum("AssistantReasonCode"),
};
export const effort = value(ASSISTANT_EFFORTS, "AssistantEffort");
export const fundingMode = value(RUN_FUNDING_MODES, "AssistantFundingMode");
