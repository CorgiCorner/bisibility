import { addDays, pacificToday } from "./dates";

export function isSettledAiPageDay(day: string, fetchedAt: Date) {
  return pacificToday(fetchedAt) >= aiPageSettlementDay(day);
}

// An early finalized response can still be empty while AI page data is settling.
export function aiPageSettlementDay(day: string) {
  return addDays(day, 3);
}
