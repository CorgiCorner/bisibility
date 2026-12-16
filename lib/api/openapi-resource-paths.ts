import { domainVerificationPaths } from "./openapi-domain-verification";
import { measurementPolicyPaths } from "./openapi-measurement-policy";
import { pageParameters } from "./openapi-parameters";
import { problemResponse } from "./openapi-problem";
import { publicIdSchema } from "./openapi-public-id";
import { sdkName } from "./openapi-sdk-schema";

type Bearer = (
  summary: string,
  operationId: string,
  schema: object,
  requestSchema?: object,
  parameters?: object[],
) => object;

type Ref = (name: string) => object;
type List = (schema: object) => object;

/** A cursor page. Pages of a component are named `<Component>Page` for SDK generators. */
export function resourceList(schema: object) {
  const meta = {
    properties: { next_cursor: { type: ["string", "null"] } },
    required: ["next_cursor"],
    type: "object",
    ...sdkName("PageMeta"),
  };
  const item = "$ref" in schema ? String(schema.$ref).split("/").pop() : undefined;
  return {
    properties: {
      data: { items: schema, type: "array" },
      meta,
    },
    required: ["data", "meta"],
    type: "object",
    ...(item ? sdkName(`${item}Page`) : {}),
  };
}
export function resourcePaths(input: { bearer: Bearer; list: List; ref: Ref }) {
  const { bearer, list, ref } = input;
  const ruleParameters = [
    { in: "path", name: "rule_id", required: true, schema: publicIdSchema("alr") },
    { $ref: "#/components/parameters/IdempotencyKey" },
  ];
  return {
    ...domainVerificationPaths(bearer),
    ...measurementPolicyPaths(bearer),
    "/alert-rules/{rule_id}": {
      delete: bearer(
        "Delete an alert rule",
        "deleteAlertRule",
        ref("AlertRuleDeleteResult"),
        undefined,
        ruleParameters,
      ),
      patch: resourceMutation(
        bearer(
          "Update an alert rule",
          "updateAlertRule",
          ref("AlertRule"),
          ref("AlertRulePatch"),
          ruleParameters,
        ),
      ),
    },
    "/competitors/{competitor_id}": {
      delete: bearer("Remove a competitor", "removeCompetitor", ref("Competitor")),
    },
    "/migration-tokens/{token_id}": {
      delete: bearer("Revoke a migration token", "revokeMigrationToken", ref("MigrationToken")),
    },
    "/projects/{project_id}/alert-rules": {
      get: bearer(
        "List alert rules",
        "listAlertRules",
        list(ref("AlertRule")),
        undefined,
        pageParameters,
      ),
      post: resourceMutation(
        bearer("Create an alert rule", "createAlertRule", ref("AlertRule"), ref("AlertRuleInput"), [
          { $ref: "#/components/parameters/IdempotencyKey" },
        ]),
        true,
      ),
    },
    "/projects/{project_id}/competitors": {
      get: bearer(
        "List competitors",
        "listCompetitors",
        {
          properties: {
            data: { items: ref("Competitor"), type: "array" },
            meta: {
              properties: {
                markets: { items: ref("CompetitorMarket"), type: "array" },
                next_cursor: { type: ["string", "null"] },
                suggestions: { items: ref("CompetitorSuggestion"), type: "array" },
              },
              required: ["next_cursor"],
              type: "object",
              ...sdkName("CompetitorPageMeta"),
            },
          },
          required: ["data", "meta"],
          type: "object",
          ...sdkName("CompetitorPage"),
        },
        undefined,
        pageParameters,
      ),
      post: resourceMutation(
        bearer("Add a competitor", "addCompetitor", ref("Competitor"), ref("CompetitorCreate"), [
          { $ref: "#/components/parameters/IdempotencyKey" },
        ]),
        true,
      ),
    },
    "/projects/{project_id}/competitors/{competitor_id}": {
      delete: bearer(
        "Remove a competitor",
        "removeProjectCompetitor",
        ref("CompetitorDeleteResult"),
        undefined,
        [
          { in: "path", name: "competitor_id", required: true, schema: publicIdSchema("cmp") },
          { $ref: "#/components/parameters/IdempotencyKey" },
        ],
      ),
    },
    "/projects/{project_id}/migration-tokens": {
      get: bearer("List migration tokens", "listMigrationTokens", list(ref("MigrationToken"))),
      post: bearer("Mint a migration token", "mintMigrationToken", ref("MigrationToken")),
    },
    "/projects/{project_id}/migration-tokens/{token_id}": {
      delete: bearer(
        "Revoke a migration token",
        "revokeProjectMigrationToken",
        ref("MigrationToken"),
      ),
    },
    "/projects/{project_id}/notification-preferences": {
      get: bearer(
        "Get notification preferences",
        "getNotificationPreferences",
        ref("NotificationPreferences"),
      ),
      patch: preferenceMutation(
        bearer(
          "Update notification preferences",
          "updateNotificationPreferences",
          ref("NotificationPreferencesUpdated"),
          ref("NotificationPreferencesPatch"),
          [{ $ref: "#/components/parameters/IdempotencyKey" }],
        ),
      ),
    },
    "/projects/{project_id}/provider-budgets": {
      get: bearer("List provider budgets", "listProviderBudgets", list(ref("ProviderBudgets"))),
    },
    "/projects/{project_id}/providers": {
      get: bearer("List providers", "listProviders", list(ref("Provider"))),
    },
    "/projects/{project_id}/providers/{provider_id}": {
      delete: bearer("Disconnect a provider", "disconnectProvider", ref("Provider")),
      patch: bearer(
        "Update provider settings",
        "updateProviderSettings",
        ref("Provider"),
        ref("ProviderConnect"),
      ),
    },
    "/projects/{project_id}/providers/{provider_id}/budgets": {
      patch: bearer(
        "Update provider budgets",
        "updateProviderBudgets",
        ref("ProviderBudgets"),
        ref("ProviderBudgetsUpdate"),
      ),
    },
    "/projects/{project_id}/providers/{provider_id}/connect": {
      post: {
        ...bearer("Connect a provider", "connectProvider", ref("Provider"), ref("ProviderConnect")),
        description:
          "A new SERP connection starts disabled unless no other SERP connection is enabled, and is placed after existing SERP connections.",
      },
    },
    "/projects/{project_id}/providers/{provider_id}/test": {
      post: bearer(
        "Test a provider connection",
        "testProviderConnection",
        ref("ProviderTestResult"),
        ref("ProviderConnect"),
      ),
    },
    "/projects/{project_id}/saved-views/{view_id}": {
      delete: bearer("Delete a saved view", "deleteProjectSavedView", ref("SavedView")),
    },
    "/projects/{project_id}/team/invites": {
      get: bearer("List team invites", "listTeamInvites", list(ref("TeamInvite"))),
      post: bearer(
        "Create a team invite",
        "createTeamInvite",
        ref("TeamInvite"),
        ref("TeamInviteCreate"),
      ),
    },
    "/projects/{project_id}/team/invites/{invite_id}": {
      delete: bearer("Revoke a team invite", "revokeProjectTeamInvite", ref("TeamInvite")),
    },
    "/projects/{project_id}/team/members": {
      get: bearer("List team members", "listTeamMembers", list(ref("TeamMember"))),
    },
    "/projects/{project_id}/triggered-alerts": {
      get: bearer(
        "List triggered alerts",
        "listTriggeredAlerts",
        list(ref("TriggeredAlert")),
        undefined,
        pageParameters,
      ),
    },
    "/saved-views/{view_id}": {
      delete: bearer("Delete a saved view", "deleteSavedView", ref("SavedView")),
    },
    "/team/invites/{invite_id}": {
      delete: bearer("Revoke a team invite", "revokeTeamInvite", ref("TeamInvite")),
    },
  };
}

function resourceMutation(operation: object, created = false) {
  const raw = operation as { requestBody: object; responses: Record<string, object> };
  const { "200": success, ...errors } = raw.responses;
  return {
    ...operation,
    requestBody: { ...raw.requestBody, required: true },
    responses: { [created ? "201" : "200"]: success, ...errors },
  };
}

function preferenceMutation(operation: object) {
  const raw = operation as { responses: Record<string, object> };
  return {
    ...operation,
    responses: {
      ...raw.responses,
      "500": problemResponse(
        "Save status could not be confirmed. When available, details.current_preferences contains the persisted state.",
      ),
    },
  };
}
