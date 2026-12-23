import "server-only";
import { z } from "zod";

const inputSchema = z
  .object({ phase: z.number().int().positive(), runId: z.string().min(1).max(64) })
  .strict();

export async function executeAssistantAppRunActivity(value: { phase: number; runId: string }) {
  const input = inputSchema.parse(value);
  // The assistant reaches the whole API surface, so a worker loads it with the first question.
  const { executeAppRun } = await import("../assistant/app-run-worker");
  return executeAppRun(input);
}
