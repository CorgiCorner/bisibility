import { vi } from "vitest";

const HEIGHT_PROPERTIES = ["clientHeight", "offsetHeight"] as const;
const WIDTH_PROPERTIES = ["clientWidth", "offsetWidth"] as const;
type SizeProperty = (typeof HEIGHT_PROPERTIES | typeof WIDTH_PROPERTIES)[number];

function readerOf(property: SizeProperty) {
  // The client sizes are declared on Element, the offset sizes on HTMLElement.
  const descriptor =
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, property) ??
    Object.getOwnPropertyDescriptor(Element.prototype, property);
  return descriptor?.get;
}

function stubSize(properties: readonly SizeProperty[], size: number | undefined) {
  if (size === undefined) return [];
  return properties.map((property) => {
    const read = readerOf(property);
    return vi.spyOn(HTMLElement.prototype, property, "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      // The root element's client size is the viewport, which popup placement depends on.
      return this === document.documentElement ? read?.call(this) : size;
    });
  });
}

/**
 * jsdom performs no layout, so every element measures zero and size-driven UI (virtualized table
 * bodies, chart containers) renders nothing. Gives every HTML element the same box. Both the inner
 * and the outer size are set, because which one a library reads is its own detail.
 */
export function stubElementSize({ height, width }: { height?: number; width?: number }) {
  const spies = [...stubSize(HEIGHT_PROPERTIES, height), ...stubSize(WIDTH_PROPERTIES, width)];
  return {
    restore: () => {
      for (const spy of spies) spy.mockRestore();
    },
  };
}
