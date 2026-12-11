export type CsvDelimiter = "," | ";" | "\t";

const UTF8_BOM = "\uFEFF";

export function stripUtf8Bom(value: string): string {
  return value.startsWith(UTF8_BOM) ? value.slice(1) : value;
}

function countUnquotedDelimiters(line: string): Record<CsvDelimiter, number> {
  const counts: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') index += 1;
      else quoted = !quoted;
      continue;
    }
    if (!quoted && (char === "," || char === ";" || char === "\t")) {
      counts[char] += 1;
    }
  }
  return counts;
}

/**
 * Infers comma, semicolon (Polish/EU Excel), or tab delimiter from the leading rows.
 * Commas remain the tie-breaker so standard CSV files and single-column lists keep prior behavior.
 */
export function detectCsvDelimiter(csv: string): CsvDelimiter {
  const cleaned = stripUtf8Bom(csv);
  const sampleLines = cleaned
    .split(/\r\n|\n|\r/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5);
  if (sampleLines.length === 0) return ",";

  const totals: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  for (const line of sampleLines) {
    const lineCounts = countUnquotedDelimiters(line);
    totals[","] += lineCounts[","];
    totals[";"] += lineCounts[";"];
    totals["\t"] += lineCounts["\t"];
  }

  const firstCounts = countUnquotedDelimiters(sampleLines[0] ?? "");
  if (totals["\t"] > 0 && totals["\t"] > totals[","] && totals["\t"] >= totals[";"]) {
    if (firstCounts["\t"] > 0 || totals[","] === 0) return "\t";
  }
  if (totals[";"] > 0 && totals[";"] > totals[","]) {
    if (firstCounts[";"] > 0 || totals[","] === 0) return ";";
  }
  return ",";
}

export function headerKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łŁ]/g, "l")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export const columnAliases = {
  city: ["city", "miasto"],
  device: ["device", "urzadzenie"],
  intent: ["intent", "intencja"],
  keyword: [
    "keyword",
    "keywords",
    "query",
    "topqueries",
    "searchterm",
    "searchterms",
    "phrase",
    "slowokluczowe",
    "fraza",
    "frazy",
    "zapytanie",
  ],
  language: ["language", "lang", "hl", "jezyk"],
  location: ["country", "geo", "location", "kraj", "lokalizacja"],
  locationKey: ["locationkey"],
  tags: ["tag", "tags", "tagi", "label", "labels", "group", "groups"],
  targetUrl: ["targeturl", "url", "landingpage", "currenturl", "page"],
  topic: ["topic", "temat"],
} as const;
export const recognizedHeaderAliases = new Set<string>(Object.values(columnAliases).flat());
