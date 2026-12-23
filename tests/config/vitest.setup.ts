import "@testing-library/jest-dom/vitest";
import "./vitest.setup.common";
import { expect, vi } from "vitest";

declare module "vitest" {
  // Merged declarations must repeat Vitest's own type parameters.
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    /**
     * Checks styles as the component declares them. Use it for `var()` and other values that
     * depend on the page: `toHaveStyle` compares computed styles, and tests load no stylesheet,
     * so a variable there resolves to the property's initial value.
     */
    toHaveInlineStyle(expected: Record<string, string>): R;
  }
}

function readStyle(style: CSSStyleDeclaration, property: string): string {
  if (property.startsWith("--")) return style.getPropertyValue(property);
  return String(Reflect.get(style, property) ?? "");
}

expect.extend({
  toHaveInlineStyle(element: HTMLElement | SVGElement, expected: Record<string, string>) {
    const actual: Record<string, string> = {};
    const wanted: Record<string, string> = {};
    for (const [property, value] of Object.entries(expected)) {
      // Let the same parser normalize both sides, for example the order of terms in calc().
      const probe = element.ownerDocument.createElement("div").style;
      if (property.startsWith("--")) probe.setProperty(property, value);
      else Reflect.set(probe, property, value);
      wanted[property] = readStyle(probe, property);
      if (!wanted[property]) throw new Error(`Invalid style in test: ${property}: ${value}`);
      actual[property] = readStyle(element.style, property);
    }
    if (Object.keys(wanted).length === 0) throw new Error("No styles to check");
    return {
      actual,
      expected: wanted,
      message: () =>
        `expected element ${this.isNot ? "not " : ""}to declare ${JSON.stringify(wanted)}, got ${JSON.stringify(actual)}`,
      pass: Object.entries(wanted).every(([property, value]) => actual[property] === value),
    };
  },
});

// DOM fixtures never invoke authenticated server actions. Review scenarios override this port.
vi.mock(
  "@/lib/schedules/preview-client",
  () => import("@/.storybook/schedule-review-action-stubs"),
);

import { CompressionStream, DecompressionStream, ReadableStream } from "node:stream/web";

globalThis.CompressionStream ??= CompressionStream as typeof globalThis.CompressionStream;
globalThis.DecompressionStream ??= DecompressionStream as typeof globalThis.DecompressionStream;
globalThis.ReadableStream ??= ReadableStream as typeof globalThis.ReadableStream;

// jsdom has no layout observer. Layout and animation contracts run in the browser project.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = ResizeObserverStub;
}
