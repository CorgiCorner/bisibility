import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { CloseoutExecutionError } from "@/lib/metering/history-closeout/execution-error";
import { listUnknownCloseoutCandidates } from "@/lib/metering/unknown-closeout/list";
import { unknownCloseoutPolicy } from "@/lib/metering/unknown-closeout/manifest";
import { UnknownCloseoutRefusal } from "@/lib/metering/unknown-closeout/refusal";
import {
  applyUnknownCloseout,
  previewUnknownCloseout,
} from "@/lib/metering/unknown-closeout/service";
import { operatorTransaction } from "./closeout-historical-finances";

const help = `Close own-key provider requests whose cost stays unknown (privileged database access required)
  --list --namespace <ns> [--after <operationId>]   List requests that keep a connection paused
  --manifest <file.json>                            Read-only preview (default)
  --manifest <file.json> --apply --policy ${unknownCloseoutPolicy} --expected-hash <planHash>
Set DATABASE_URL through your protected environment; never pass it as an argument.`;

/** The shared transaction hides every error; only our own fixed reasons may pass it. */
async function withRefusal<T>(work: () => Promise<T>, record: (refusal: UnknownCloseoutRefusal) => void) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof UnknownCloseoutRefusal) record(error);
    throw error;
  }
}

/** Preview is read-only. Apply records a disposition, never a financial receipt. */
export async function runUnknownCloseout(
  databaseUrl: string,
  manifest: unknown,
  expectedHash?: string,
) {
  if (expectedHash !== undefined && !/^[a-f0-9]{64}$/.test(expectedHash))
    throw new Error("Invalid plan hash");
  let refusal: UnknownCloseoutRefusal | undefined;
  const record = (error: UnknownCloseoutRefusal) => {
    refusal = error;
  };
  try {
    return expectedHash
      ? await operatorTransaction(databaseUrl, "apply", 120000, (tx) =>
          withRefusal(() => applyUnknownCloseout(tx, manifest, expectedHash), record),
        )
      : await operatorTransaction(databaseUrl, "read_only_preview", 120000, (tx) =>
          withRefusal(() => previewUnknownCloseout(tx, manifest), record),
        );
  } catch (error) {
    throw refusal ?? error;
  }
}

export async function listUnknownCloseouts(
  databaseUrl: string,
  query: { namespace: string; after?: string },
) {
  return operatorTransaction(databaseUrl, "read_only_list", 120000, (tx) =>
    listUnknownCloseoutCandidates(tx, query),
  );
}

async function main() {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean" },
      list: { type: "boolean" },
      namespace: { type: "string" },
      after: { type: "string" },
      manifest: { type: "string" },
      apply: { type: "boolean" },
      "expected-hash": { type: "string" },
      policy: { type: "string" },
    },
    strict: true,
  });
  if (values.help) return help;
  if (!process.env.DATABASE_URL) throw new Error("An explicit manifest and target are required");
  if (values.list) {
    if (!values.namespace || values.manifest || values.apply)
      throw new Error("Listing needs only a namespace");
    return listUnknownCloseouts(process.env.DATABASE_URL, {
      namespace: values.namespace,
      after: values.after,
    });
  }
  if (!values.manifest) throw new Error("An explicit manifest and target are required");
  if (!!values.apply !== !!values["expected-hash"])
    throw new Error("Apply requires the exact preview hash");
  if (values.apply && values.policy !== unknownCloseoutPolicy)
    throw new Error("Confirm the unknown-cost policy");
  return runUnknownCloseout(
    process.env.DATABASE_URL,
    JSON.parse(await readFile(values.manifest, "utf8")),
    values["expected-hash"],
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await main();
    console.log(typeof result === "string" ? result : JSON.stringify(result));
  } catch (error) {
    console.error("Unknown-cost closeout refused; no partial batch is committed.");
    if (error instanceof UnknownCloseoutRefusal) console.error(error.message);
    if (error instanceof CloseoutExecutionError) console.error(JSON.stringify(error.execution));
    process.exitCode = 1;
  }
}
