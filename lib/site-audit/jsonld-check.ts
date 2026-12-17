import type { DefaultTreeAdapterMap } from "parse5";

function scriptText(node: DefaultTreeAdapterMap["element"]): string {
  const parts: string[] = [];
  for (const child of node.childNodes ?? []) {
    if ("value" in child && typeof child.value === "string") {
      parts.push(child.value);
    }
  }
  return parts.join("");
}

function readSchemaTypes(entry: Record<string, unknown>): string[] {
  const rawType = entry["@type"];
  if (typeof rawType === "string") return [rawType];
  if (Array.isArray(rawType)) {
    return rawType.filter((value): value is string => typeof value === "string");
  }
  return [];
}

function hasValue(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value && typeof value === "object");
}

function validateRichResultNode(node: unknown, errors: string[]) {
  if (!node || typeof node !== "object" || Array.isArray(node)) {
    errors.push("JSON-LD item must be a JSON object.");
    return;
  }
  const entry = node as Record<string, unknown>;
  const graph = entry["@graph"];
  if (Array.isArray(graph)) {
    if (!hasValue(entry["@context"])) {
      errors.push("JSON-LD @graph node is missing @context.");
    }
    for (const child of graph) {
      if (errors.length >= 3) break;
      validateRichResultNode(child, errors);
    }
    return;
  }

  const types = readSchemaTypes(entry);
  if (!types.length) {
    errors.push("JSON-LD object is missing @type.");
    return;
  }

  for (const schemaType of types) {
    if (schemaType === "Article" || schemaType === "BlogPosting" || schemaType === "NewsArticle") {
      if (!hasValue(entry.headline)) {
        errors.push(`${schemaType} schema is missing required property "headline".`);
      }
      if (!hasValue(entry.author) && !hasValue(entry.datePublished)) {
        errors.push(`${schemaType} schema is missing "author" or "datePublished".`);
      }
    } else if (schemaType === "Product") {
      if (!hasValue(entry.name)) {
        errors.push('Product schema is missing required property "name".');
      }
      if (!hasValue(entry.offers) && !hasValue(entry.review) && !hasValue(entry.aggregateRating)) {
        errors.push('Product schema requires "offers", "review", or "aggregateRating".');
      }
    } else if (schemaType === "FAQPage" && !hasValue(entry.mainEntity)) {
      errors.push('FAQPage schema is missing required property "mainEntity".');
    } else if (schemaType === "BreadcrumbList" && !hasValue(entry.itemListElement)) {
      errors.push('BreadcrumbList schema is missing required property "itemListElement".');
    } else if (schemaType === "Organization" && !hasValue(entry.name)) {
      errors.push('Organization schema is missing required property "name".');
    }
    if (errors.length >= 3) break;
  }
}

/** Validates JSON-LD structured data blocks for syntax and Google Rich Results fields. */
export function inspectJsonLdScripts(nodes: DefaultTreeAdapterMap["element"][]): string[] {
  const errors: string[] = [];
  for (const node of nodes) {
    if (node.tagName !== "script") continue;
    const typeAttr = node.attrs
      .find((attr) => attr.name.toLowerCase() === "type")
      ?.value?.trim()
      .toLowerCase();
    if (typeAttr !== "application/ld+json") continue;
    const raw = scriptText(node).trim();
    if (!raw) {
      errors.push("Empty JSON-LD script block.");
      if (errors.length >= 3) break;
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      errors.push("Invalid JSON syntax inside JSON-LD structured data.");
      if (errors.length >= 3) break;
      continue;
    }
    const entries = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of entries) {
      if (errors.length >= 3) break;
      if (
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        !hasValue((item as Record<string, unknown>)["@context"]) &&
        !Array.isArray(parsed)
      ) {
        errors.push("JSON-LD block is missing @context.");
      }
      validateRichResultNode(item, errors);
    }
    if (errors.length >= 3) break;
  }
  return errors.slice(0, 3);
}
