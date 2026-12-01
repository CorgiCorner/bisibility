import type { JsonObject } from "./types";

export const scheduleToolNames = {
  listSchedules: "list_schedules",
  getSchedule: "get_schedule",
  previewScheduleChange: "preview_schedule_change",
  createSchedule: "create_schedule",
  updateSchedule: "update_schedule",
  setKeywordSchedule: "set_keyword_schedule",
} as const;

const names = new Set<string>(Object.values(scheduleToolNames));

export function scheduleToolScope(name: string, input: JsonObject): "read" | "write" | null {
  if (name === "list_schedules" || name === "get_schedule") return "read";
  if (names.has(name) || (name === "add_keywords" && "schedule_id" in input)) return "write";
  return null;
}
