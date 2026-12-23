import { vi } from "vitest";

const { createRequire } = process.getBuiltinModule("node:module");

type LocationImplementation = {
  assign(url: string): void;
  reload(): void;
  href: string;
};

// Node's own require returns the jsdom copy that built this window. An import would load a second
// copy inside the VM context, and that copy does not know this window's objects.
function locationImplementation(): LocationImplementation {
  const { implForWrapper } = createRequire(import.meta.url)("jsdom/lib/generated/idl/utils.js") as {
    implForWrapper(wrapper: object): LocationImplementation | null;
  };
  const implementation = implForWrapper(window.location);
  if (!implementation) throw new Error("Could not find jsdom's Location implementation");
  return implementation;
}

// jsdom's public Location methods are non-configurable in its VM context.
export function stubLocation(options: {
  assign?: (url: string) => void;
  reload?: () => void;
  setHref?: (url: string) => void;
  url?: string;
}): () => void {
  const environment = globalThis as typeof globalThis & {
    jsdom: { reconfigure(options: { url: string }): void };
  };
  const originalUrl = window.location.href;
  const implementation = locationImplementation();
  const restore: Array<() => void> = [];
  if (options.url) environment.jsdom.reconfigure({ url: options.url });
  if (options.assign) {
    const spy = vi.spyOn(implementation, "assign").mockImplementation(options.assign);
    restore.push(() => spy.mockRestore());
  }
  if (options.reload) {
    const spy = vi.spyOn(implementation, "reload").mockImplementation(options.reload);
    restore.push(() => spy.mockRestore());
  }
  if (options.setHref) {
    const spy = vi.spyOn(implementation, "href", "set").mockImplementation(options.setHref);
    restore.push(() => spy.mockRestore());
  }
  return () => {
    for (const undo of restore) undo();
    if (options.url) environment.jsdom.reconfigure({ url: originalUrl });
  };
}
