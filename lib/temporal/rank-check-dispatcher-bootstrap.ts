import "server-only";

import { isRankCheckDispatcherEnabled } from "../rank-check/dispatcher-config";
import {
  RANK_CHECK_DISPATCHER_SCHEDULE_ID,
  RANK_CHECK_DISPATCHER_WORKFLOW_TYPE,
} from "../rank-check/dispatcher-constants";
import {
  dispatcherClaimsAllowed,
  type RankCheckSchedulerMode,
  rankCheckSchedulerMode,
} from "../rank-check/scheduler-mode";
import {
  type BootstrapScheduleClient,
  type EnsureScheduleResult,
  ensureSingletonSchedule,
  envDuration,
} from "./bootstrap";

const DEFAULT_DISPATCHER_INTERVAL = "1 minute";

export { isRankCheckDispatcherEnabled };

function dispatcherInterval() {
  return envDuration(process.env.RANK_CHECK_DISPATCHER_INTERVAL, DEFAULT_DISPATCHER_INTERVAL);
}

export async function ensureRankCheckDispatcherSchedule(
  client?: BootstrapScheduleClient,
  mode: RankCheckSchedulerMode = rankCheckSchedulerMode(),
): Promise<EnsureScheduleResult> {
  return ensureSingletonSchedule(
    {
      enabled: dispatcherClaimsAllowed(mode),
      convergeSpec: true,
      memo: { kind: "rank-check-dispatcher" },
      note: "Due rank-check dispatcher",
      scheduleId: RANK_CHECK_DISPATCHER_SCHEDULE_ID,
      spec: { intervals: [{ every: dispatcherInterval() }] },
      workflowType: RANK_CHECK_DISPATCHER_WORKFLOW_TYPE,
    },
    client,
  );
}
