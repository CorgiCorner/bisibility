import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readMessageCatalog } from "./catalog-files.server";

const messagesRoot = resolve(import.meta.dirname, "../messages");

describe("message catalog files", () => {
  it("reads and parses a catalog under the messages root", async () => {
    const source = JSON.parse(
      await readFile(resolve(messagesRoot, "core/en/account.json"), "utf8"),
    );

    await expect(readMessageCatalog("core/en/account.json")).resolves.toEqual(source);
  });

  it("parses each catalog once per process", () => {
    expect(readMessageCatalog("core/en/auth.json")).toBe(readMessageCatalog("core/en/auth.json"));
  });

  it.each([
    "../package.json",
    "core/en/../../package.json",
    "/etc/passwd.json",
    "core/en/account.ts",
    "core/en/nested/account.json",
    "core/en/account.json\0",
  ])("refuses the path %j before touching the disk", (relativePath) => {
    expect(() => readMessageCatalog(relativePath)).toThrow("Invalid message catalog path");
  });

  it("does not keep a failed read cached", async () => {
    const missing = "core/en/not-a-catalog.json";

    const first = readMessageCatalog(missing);
    await expect(first).rejects.toThrow();
    const second = readMessageCatalog(missing);

    expect(second).not.toBe(first);
    await expect(second).rejects.toThrow();
  });
});
