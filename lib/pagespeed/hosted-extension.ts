import "server-only";

import type { HostedPageSpeedAccess } from "@/lib/pagespeed/admission";

export async function hostedPageSpeedAccess(
  _projectId: string,
  _now: Date,
): Promise<HostedPageSpeedAccess | null> {
  return null;
}
