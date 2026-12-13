import { DeliveryChannelsField } from "@/components/alerts/DeliveryChannelsField";
import { RecipientFields } from "@/components/alerts/NewRuleDrawerControls";
import { WebhookEndpointEditor } from "@/components/alerts/WebhookEndpointEditor";
import type { AlertTargetOptions } from "@/lib/alerts/alert-data";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import { AI_SEARCH_METRIC_CHANGE } from "@/lib/alerts/schema";
import { useTranslations } from "next-intl";
import type { UseFormReturn } from "react-hook-form";

type NewRuleDeliveryFieldsProps = Pick<UseFormReturn<NewRuleForm>, "setValue" | "watch"> & {
  deleteWebhookEndpointAction?: (input: unknown) => Promise<unknown>;
  projectId: string;
  targets: AlertTargetOptions;
  testWebhookEndpointAction?: (input: unknown) => Promise<unknown>;
  upsertWebhookEndpointAction?: (input: unknown) => Promise<unknown>;
};

export function NewRuleDeliveryFields({
  deleteWebhookEndpointAction,
  projectId,
  setValue,
  targets,
  testWebhookEndpointAction,
  upsertWebhookEndpointAction,
  watch,
}: Readonly<NewRuleDeliveryFieldsProps>) {
  const t = useTranslations("projectAlerts.drawer");

  return (
    <section>
      <div className="mb-[9px] font-sans tabular-nums text-[10px] uppercase tracking-[0.5px] text-fg-muted">
        {t("delivery")}
      </div>
      <DeliveryChannelsField
        setValue={setValue}
        slackAvailable={
          watch("conditionType") === AI_SEARCH_METRIC_CHANGE && targets.aiSearchSlackAvailable
        }
        watch={watch}
      />
      {watch("channels").includes("email") ? (
        <RecipientFields
          recipientIds={watch("recipientIds") ?? []}
          setValue={setValue}
          targets={targets}
        />
      ) : null}
      {watch("channels").includes("webhook") && upsertWebhookEndpointAction ? (
        <WebhookEndpointEditor
          action={upsertWebhookEndpointAction}
          allowPrivateNetwork={targets.webhookPrivateNetworkAllowed ?? false}
          deleteAction={deleteWebhookEndpointAction}
          endpoints={targets.webhookEndpoints ?? []}
          projectId={projectId}
          testAction={testWebhookEndpointAction}
        />
      ) : null}
    </section>
  );
}
