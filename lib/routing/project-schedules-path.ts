import { appPath, type ProjectRef } from "./app-path";

export function projectSchedulesPath(projectRef: ProjectRef, publicId?: string): string {
  return appPath(projectRef, "schedules", publicId ?? "");
}

export function newProjectSchedulePath(
  projectRef: ProjectRef,
  keywordRefs: readonly string[],
): string {
  const query = new URLSearchParams();
  for (const ref of keywordRefs) query.append("keyword", ref);
  return projectSchedulesPath(projectRef, "new") + (query.size ? `?${query}` : "");
}
