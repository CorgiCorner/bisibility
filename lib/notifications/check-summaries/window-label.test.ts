import { localeValues } from "@/i18n/config";
import { describe, expect, it } from "vitest";
import { formatCheckWindowLabel } from "./window-label";

describe("CN-4 viewer-timezone half-open labels", () => {
  it.each(localeValues)("formats normal, repeated and skipped Warsaw hours in %s", (locale) => {
    // Danish, Finnish and Indonesian write clock times with a dot (02.00); offsets keep a colon.
    const separator =
      new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(0)
        .find((part) => part.type === "literal")?.value ?? ":";
    const clock = (text: string) =>
      text.replace(/(?<!UTC[+-])(\d{2}):(\d{2})/g, `$1${separator}$2`);
    const label = (start: string, end: string) =>
      formatCheckWindowLabel({ start, end, timeZone: "Europe/Warsaw", locale });
    expect(label("2026-10-24T00:00:00Z", "2026-10-24T01:00:00Z")).toBe(clock("02:00–03:00"));
    expect(label("2026-10-25T00:00:00Z", "2026-10-25T01:00:00Z")).toBe(
      clock("02:00–02:00 (UTC+02:00 → UTC+01:00)"),
    );
    expect(label("2026-10-25T01:00:00Z", "2026-10-25T02:00:00Z")).toBe(
      clock("02:00–03:00 (UTC+01:00)"),
    );
    expect(label("2026-03-29T00:00:00Z", "2026-03-29T01:00:00Z")).toBe(
      clock("01:00–03:00 (UTC+01:00 → UTC+02:00)"),
    );
    expect(
      formatCheckWindowLabel({
        start: "2026-10-25T00:00:00Z",
        end: "2026-10-25T01:00:00Z",
        timeZone: "UTC",
        locale,
      }),
    ).toBe(clock("00:00–01:00"));
  });
  it("keeps the dot clock separator where the locale writes one", () => {
    expect(
      formatCheckWindowLabel({
        start: "2026-10-24T00:00:00Z",
        end: "2026-10-24T01:00:00Z",
        timeZone: "Europe/Warsaw",
        locale: "da",
      }),
    ).toBe("02.00–03.00");
  });
  it("does not invent a valid range from invalid, empty or reversed instants", () => {
    for (const [start, end] of [
      ["invalid", "2026-10-25T01:00:00Z"],
      ["2026-10-25T01:00:00Z", "invalid"],
      ["2026-10-25T01:00:00Z", "2026-10-25T01:00:00Z"],
      ["2026-10-25T01:00:00Z", "2026-10-25T00:00:00Z"],
      // The first and last instants a date can hold: the day beside them does not exist.
      ["+275760-09-12T23:00:00.000Z", "+275760-09-13T00:00:00.000Z"],
      ["-271821-04-20T00:00:00.000Z", "-271821-04-20T01:00:00.000Z"],
    ] as const) {
      expect(formatCheckWindowLabel({ start, end, timeZone: "UTC", locale: "en" })).toBeNull();
    }
  });
});
