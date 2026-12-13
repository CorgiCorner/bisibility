import { aiPageSettlementDay, isSettledAiPageDay } from "@/lib/search-insights/ai-page-settlement";
import { addDays, dateKey } from "@/lib/search-insights/dates";

export function targetPageDays(
  start: string,
  end: string,
  partitions: readonly { date: Date; fetchedAt: Date }[],
  today: string,
) {
  const existing = new Map(partitions.map(({ date, fetchedAt }) => [dateKey(date), fetchedAt]));
  const missing: string[] = [];
  const unsettled: string[] = [];
  for (let day = end; day >= start; day = addDays(day, -1)) {
    const fetched = existing.get(day);
    if (!fetched) missing.push(day);
    else if (today >= aiPageSettlementDay(day) && !isSettledAiPageDay(day, fetched))
      unsettled.push(day);
  }
  // Settle recent partitions before the historical backlog can delay their refetch.
  return [...unsettled.reverse(), ...missing];
}
