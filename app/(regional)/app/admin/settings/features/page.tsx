import { InstanceFeatures } from "@/components/admin/InstanceFeatures";
import { OverviewRefreshPolicyCard } from "@/components/admin/OverviewRefreshPolicyCard";
import { AdminRouteFrame } from "@/components/admin/pages/AdminRouteFrame";
import { requireInstanceAdmin } from "@/lib/auth/instance-admin";
import { projectSeoChallengeEnabled } from "@/lib/challenge-report/feature";
import { readDemoConfig } from "@/lib/demo/config";
import { isCloud } from "@/lib/deployment/deployment";
import { domainVerificationEnabled } from "@/lib/domain-verification/feature";
import { readOverviewRefreshPolicy } from "@/lib/project-overview-refresh/policy";

export default async function Page() {
  await requireInstanceAdmin();
  const [challengeOn, verificationOn, overviewRefreshPolicy] = await Promise.all([
    projectSeoChallengeEnabled(),
    domainVerificationEnabled(),
    readOverviewRefreshPolicy(),
  ]);
  const editable = readDemoConfig().kind === "disabled";
  return (
    <AdminRouteFrame view="Features">
      <div className="grid gap-4">
        <InstanceFeatures
          domainVerificationEnabled={verificationOn}
          editable={editable}
          enabled={challengeOn}
        />
        <OverviewRefreshPolicyCard
          editable={editable}
          initialPolicy={overviewRefreshPolicy}
          showCloudPolicy={isCloud}
        />
      </div>
    </AdminRouteFrame>
  );
}
