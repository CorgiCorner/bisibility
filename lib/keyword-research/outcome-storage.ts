import "server-only";
import { maybePersistKeywordResearchSnapshot } from "./snapshot";
import type { KeywordResearchOutcome } from "./types";
import { serpScope, withStoredSerpStrength } from "./weak-spots-store";

async function withSerpStrength(
  outcome: KeywordResearchOutcome,
  input: { location: { gl: string; hl: string }; project: { domain: string | null; id: string } },
): Promise<KeywordResearchOutcome> {
  if (!outcome.ok || !("rows" in outcome)) return outcome;
  const rows = await withStoredSerpStrength(outcome.rows, {
    scope: serpScope(input.location.gl, input.location.hl),
    projectDomain: input.project.domain,
    projectId: input.project.id,
  });
  return rows === outcome.rows ? outcome : { ...outcome, rows };
}

/** Saves the research rows first, so stored checks are never copied into a snapshot. */
export async function storeResearchOutcome(
  input: Parameters<typeof maybePersistKeywordResearchSnapshot>[0] & {
    project: { domain: string | null };
  },
): Promise<KeywordResearchOutcome> {
  let storageWarning = false;
  try {
    await maybePersistKeywordResearchSnapshot(input);
  } catch (error) {
    console.error("[keyword-research] Failed to persist a Research snapshot.", error);
    storageWarning = true;
  }
  const outcome = await withSerpStrength(input.outcome, input);
  return storageWarning ? Object.assign({}, outcome, { storageWarning: true }) : outcome;
}
