/// <reference types="vite/client" />

import { assertMessageCatalog, type MessageCatalog } from "@/i18n/catalog-contract";

// The app reads message catalogs from disk (`i18n/catalog-files.server.ts`), which a browser
// cannot do. Stories load the same JSON files on demand through Vite instead.
const catalogs = import.meta.glob<{ default: unknown }>("../messages/**/*.json");

export async function readMessageCatalog(relativePath: string): Promise<MessageCatalog> {
  const load = catalogs[`../messages/${relativePath}`];
  if (!load) throw new Error(`Unknown message catalog: ${relativePath}`);
  const catalog = (await load()).default;
  assertMessageCatalog(catalog);
  return catalog;
}
