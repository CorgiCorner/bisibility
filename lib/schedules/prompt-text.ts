/** Loads only the newest revision, which is the text that a run sends and pays for. */
export const latestPromptText = {
  orderBy: { ordinal: "desc" },
  select: { text: true },
  take: 1,
} as const;

export function currentPromptText(prompt: { revisions: readonly { text: string }[] }) {
  return prompt.revisions[0]?.text ?? "";
}

export const promptTopicState = { select: { archivedAt: true, pausedAt: true } } as const;

type Pausable = { archivedAt: Date | null; pausedAt: Date | null };

/** A run skips prompts that are paused or archived, and every prompt of such a topic. */
export function isActivePrompt(prompt: Pausable & { topic: Pausable | null }) {
  const stopped = (item: Pausable | null) => Boolean(item?.archivedAt || item?.pausedAt);
  return !stopped(prompt) && !stopped(prompt.topic);
}
