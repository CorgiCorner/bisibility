import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { assertMessageCatalog, type MessageCatalog } from "./catalog-contract";

// Catalogs are read from disk when a request first needs them instead of being imported. An
// import made the compiler build one module per locale and fragment, and with every interface
// language that pushed the 8 GB managed build past its memory limit. `next.config.ts` ships the
// `messages/` tree with every server function through `outputFileTracingIncludes`, and the
// worker image copies it next to the sources, so both resolve it from the working directory.
const messagesRoot = path.join(process.cwd(), "messages");
const catalogPathPattern = /^[a-z]+\/[A-Za-z-]+\/[a-z0-9-]+\.json$/;

const parsedCatalogs = new Map<string, Promise<MessageCatalog>>();

async function readCatalogFile(relativePath: string): Promise<MessageCatalog> {
  // The path is formed from closed locale and fragment registries; tracing comes from the
  // config include above, so the bundler must not try to resolve this dynamic read.
  const text = await readFile(
    /* turbopackIgnore: true */ path.join(messagesRoot, relativePath),
    "utf8",
  );
  const catalog: unknown = JSON.parse(text);
  assertMessageCatalog(catalog);
  return catalog;
}

/**
 * Reads and validates `messages/<relativePath>`, for example `core/pl/shared.json`. Each file is
 * parsed once per server process; callers compose results with `mergeMessageCatalogs`, which
 * copies every node, so the cached catalog is never handed out or mutated. A development server
 * rereads the file on every call so catalog edits show up without a restart.
 */
export function readMessageCatalog(relativePath: string): Promise<MessageCatalog> {
  if (!catalogPathPattern.test(relativePath)) {
    throw new Error(`Invalid message catalog path: ${relativePath}`);
  }
  if (process.env.NODE_ENV === "development") return readCatalogFile(relativePath);

  let catalog = parsedCatalogs.get(relativePath);
  if (!catalog) {
    catalog = readCatalogFile(relativePath);
    parsedCatalogs.set(relativePath, catalog);
    // A failed read must not stay cached for the life of the process.
    catalog.catch(() => parsedCatalogs.delete(relativePath));
  }
  return catalog;
}
