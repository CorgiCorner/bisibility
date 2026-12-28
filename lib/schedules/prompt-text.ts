/** Loads only the newest revision, which is the text that a run sends and pays for. */
export const latestPromptText = {
  orderBy: { ordinal: "desc" },
  select: { text: true },
  take: 1,
} as const;

export function currentPromptText(prompt: { revisions: readonly { text: string }[] }) {
  return prompt.revisions[0]?.text ?? "";
}
