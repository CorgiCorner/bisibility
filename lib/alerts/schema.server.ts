import "server-only";

import { type PublicIdPrefix, parsePublicId } from "@/lib/db/public-id";
import type { z } from "zod";
import {
  alertRuleDeleteSchema,
  alertRuleToggleSchema,
  appAlertRuleFormBaseSchema,
  idSchema,
  refineAppAlertRuleForm,
  slackConnectionPlaceholderSchema,
} from "./schema";
// The private-network refinement now lives inside webhook-schema (main's
// node:net-free split); no extra server-side refine is needed here.
import { webhookEndpointMemberSchema, webhookEndpointSchema } from "./webhook-schema";

function validatePublicId(
  value: string | undefined,
  prefix: PublicIdPrefix,
  path: (string | number)[],
  ctx: z.RefinementCtx,
) {
  if (value && parsePublicId(value)?.prefix !== prefix) {
    ctx.addIssue({
      code: "custom",
      message: `Expected a ${prefix}_ public ID.`,
      path,
    });
  }
}

const ruleFormServerBase = appAlertRuleFormBaseSchema.extend({ requestId: idSchema.optional() });

function refineRuleFormServer(
  value: z.infer<typeof ruleFormServerBase>,
  ctx: z.RefinementCtx,
  mode: "create" | "patch",
) {
  refineAppAlertRuleForm(value, ctx, mode);
  validatePublicId(value.projectId, "prj", ["projectId"], ctx);
  validatePublicId(value.ruleId, "alr", ["ruleId"], ctx);
  validatePublicId(value.requestId, "alr", ["requestId"], ctx);
  value.marketIds?.forEach((id, index) => {
    validatePublicId(id, "pmkt", ["marketIds", index], ctx);
  });
  value.recipientIds?.forEach((id, index) => {
    validatePublicId(id, "usr", ["recipientIds", index], ctx);
  });
  const targetPrefix =
    value.targetType === "keyword" ? "kw" : value.targetType === "tag" ? "tag" : null;
  if (targetPrefix) {
    value.targetIds.forEach((id, index) => {
      validatePublicId(id, targetPrefix, ["targetIds", index], ctx);
    });
  }
}

export const alertRuleFormServerSchema = ruleFormServerBase.superRefine((value, ctx) =>
  refineRuleFormServer(value, ctx, "create"),
);
export const alertRuleUpdateServerSchema = ruleFormServerBase.superRefine((value, ctx) =>
  refineRuleFormServer(value, ctx, "patch"),
);
export const alertRuleToggleServerSchema = alertRuleToggleSchema.superRefine((value, ctx) => {
  validatePublicId(value.projectId, "prj", ["projectId"], ctx);
  validatePublicId(value.ruleId, "alr", ["ruleId"], ctx);
});
export const alertRuleDeleteServerSchema = alertRuleDeleteSchema.superRefine((value, ctx) => {
  validatePublicId(value.projectId, "prj", ["projectId"], ctx);
  validatePublicId(value.ruleId, "alr", ["ruleId"], ctx);
});
export const slackConnectionPlaceholderServerSchema = slackConnectionPlaceholderSchema.superRefine(
  (value, ctx) => {
    validatePublicId(value.projectId, "prj", ["projectId"], ctx);
  },
);

export const webhookEndpointServerSchema = webhookEndpointSchema.superRefine((value, ctx) => {
  validatePublicId(value.projectId, "prj", ["projectId"], ctx);
  validatePublicId(value.endpointId, "we", ["endpointId"], ctx);
});
export const webhookEndpointMemberServerSchema = webhookEndpointMemberSchema.superRefine(
  (value, ctx) => {
    validatePublicId(value.projectId, "prj", ["projectId"], ctx);
    validatePublicId(value.endpointId, "we", ["endpointId"], ctx);
  },
);

export const alertServerSchemas = {
  ruleDelete: alertRuleDeleteServerSchema,
  ruleForm: alertRuleFormServerSchema,
  ruleToggle: alertRuleToggleServerSchema,
  ruleUpdate: alertRuleUpdateServerSchema,
  slackConnectionPlaceholder: slackConnectionPlaceholderServerSchema,
  webhookEndpoint: webhookEndpointServerSchema,
  webhookEndpointMember: webhookEndpointMemberServerSchema,
};
