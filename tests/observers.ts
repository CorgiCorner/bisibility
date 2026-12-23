import { afterEach } from "vitest";

type ObserverController<TObserver, TEntry> = {
  observer: TObserver;
  trigger: (entries: TEntry[]) => void;
};

type ObserverConstructor<TObserver, TEntry> = new (
  callback: (entries: TEntry[], observer: TObserver) => void,
) => TObserver;

const originalIntersectionObserver = globalThis.IntersectionObserver;
const originalResizeObserver = globalThis.ResizeObserver;

function stubObserver<TObserver, TEntry>(
  install: (observerClass: ObserverConstructor<TObserver, TEntry>) => void,
  beforeTrigger?: (entries: TEntry[], targets: ReadonlySet<Element>) => void,
): ObserverController<TObserver, TEntry>[] {
  const controllers: ObserverController<TObserver, TEntry>[] = [];

  class MockObserver {
    readonly root = null;
    readonly rootMargin = "";
    readonly scrollMargin = "";
    readonly thresholds: number[] = [];
    readonly #targets = new Set<Element>();

    constructor(callback: (entries: TEntry[], observer: TObserver) => void) {
      const observer = this as unknown as TObserver;
      controllers.push({
        observer,
        trigger: (entries) => {
          beforeTrigger?.(entries, this.#targets);
          callback(entries, observer);
        },
      });
    }

    disconnect() {
      this.#targets.clear();
    }
    observe(target: Element) {
      this.#targets.add(target);
    }
    takeRecords(): TEntry[] {
      return [];
    }
    unobserve(target: Element) {
      this.#targets.delete(target);
    }
  }

  install(MockObserver as unknown as ObserverConstructor<TObserver, TEntry>);
  return controllers;
}

export function stubIntersectionObserver() {
  return stubObserver<IntersectionObserver, IntersectionObserverEntry>((observerClass) => {
    globalThis.IntersectionObserver = observerClass as typeof IntersectionObserver;
  });
}

/**
 * Observers may re-read the element instead of the entry, so the element takes the reported size.
 * The page root outlives a test, so it keeps its own size.
 */
function applyReportedSize(entries: ResizeObserverEntry[], targets: ReadonlySet<Element>) {
  for (const { contentRect, target } of entries) {
    for (const element of target ? [target] : targets) {
      if (element === document.documentElement || element === document.body) continue;
      Object.defineProperties(element, {
        clientHeight: { configurable: true, value: contentRect?.height ?? element.clientHeight },
        clientWidth: { configurable: true, value: contentRect?.width ?? element.clientWidth },
      });
    }
  }
}

export function stubResizeObserver() {
  return stubObserver<ResizeObserver, ResizeObserverEntry>((observerClass) => {
    globalThis.ResizeObserver = observerClass as typeof ResizeObserver;
  }, applyReportedSize);
}

afterEach(() => {
  globalThis.IntersectionObserver = originalIntersectionObserver;
  globalThis.ResizeObserver = originalResizeObserver;
});
