/** Exact charge totals in ledger units (0.0001 cent), kept apart by who funded them. */
export type PlaygroundCost = { credits: bigint; ownKey: bigint };

export type PlaygroundHistorySource = {
  aiOverview: boolean;
  cost: PlaygroundCost | null;
  createdAt: string;
  device: "desktop" | "mobile";
  id: string;
  locationId: string;
  market: string;
  text: string;
};

export type PlaygroundSearch = { text: string; device: string; locationId: string };
export const playgroundSearchKey = (search: PlaygroundSearch) =>
  JSON.stringify([search.text, search.device, search.locationId]);

export type GroupedPlaygroundHistory = Omit<PlaygroundHistorySource, "aiOverview"> & {
  overviewFetched?: true;
};

export function combinePlaygroundCosts(
  values: ReadonlyArray<PlaygroundCost | null>,
): PlaygroundCost | null {
  let total: PlaygroundCost = { credits: 0n, ownKey: 0n };
  for (const value of values) {
    if (value === null) return null;
    total = { credits: total.credits + value.credits, ownKey: total.ownKey + value.ownKey };
  }
  return total;
}

/** Overview runs mark searches with their exact identity, never add history rows. */
export function groupPlaygroundHistory(
  sources: readonly PlaygroundHistorySource[],
): GroupedPlaygroundHistory[] {
  const organic = sources.filter((source) => !source.aiOverview);
  const overviews = sources.filter((source) => source.aiOverview);
  return organic.map(({ aiOverview: _, ...run }) => {
    const matches = overviews.filter(
      (overview) => playgroundSearchKey(overview) === playgroundSearchKey(run),
    );
    return {
      ...run,
      ...(matches.length ? { overviewFetched: true as const } : {}),
      cost: combinePlaygroundCosts([run.cost, ...matches.map((match) => match.cost)]),
    };
  });
}
