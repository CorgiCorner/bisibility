import { renderAccountBillingLoading } from "@/components/settings/billing/account-extension";
import { BillingLoading } from "@/components/settings/usage/UsageLoading";

export default function SettingsBillingLoading() {
  return renderAccountBillingLoading() ?? <BillingLoading />;
}
