import { afterAll, beforeAll } from "vitest";

// Only the virtualized URL table gets a height; everything else keeps the size jsdom reports.
const properties = ["clientHeight", "offsetHeight"] as const;
const originals = properties.map((property) => ({
  descriptor: Object.getOwnPropertyDescriptor(HTMLElement.prototype, property),
  // clientHeight is declared on Element, offsetHeight on HTMLElement.
  inherited: Object.getOwnPropertyDescriptor(Element.prototype, property),
  property,
}));
beforeAll(() => {
  for (const { descriptor, inherited, property } of originals) {
    const read = descriptor?.get ?? inherited?.get;
    Object.defineProperty(HTMLElement.prototype, property, {
      configurable: true,
      get() {
        return this.matches('[data-testid="indexing-urls"]') ? 500 : (read?.call(this) ?? 0);
      },
    });
  }
});
afterAll(() => {
  for (const { descriptor, property } of originals) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, property, descriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, property);
  }
});
