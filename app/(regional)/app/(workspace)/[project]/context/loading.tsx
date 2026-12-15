import { AgentWorkspaceLoading } from "@/components/agent-reports/AgentWorkspaceLoading";
import { deploymentMode } from "@/lib/deployment/deployment";

export default function ContextLoading() {
  return <AgentWorkspaceLoading view="context" showUsageSection={deploymentMode() === "cloud"} />;
}
