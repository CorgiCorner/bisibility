import { renderWithResearchMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { groupResearchRows } from "@/lib/keyword-research/grouping";
import { emptyResearchFilters, type ResearchFilters } from "@/lib/keyword-research/view-model";
import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { ResearchFiltersDrawer } from "./ResearchFiltersDrawer";
import { serpStrengthFixture, weakSpotRow } from "./weak-spots.test-fixtures";

const rows = groupResearchRows([
  weakSpotRow("first", { serpStrength: serpStrengthFixture([50]) }),
  weakSpotRow("second", { serpStrength: serpStrengthFixture([500, 500, 500, 120]) }),
  weakSpotRow("third"),
]);

function Drawer({ onChange }: { onChange: (filters: ResearchFilters) => void }) {
  const [filters, setFilters] = useState(emptyResearchFilters);
  return (
    <ResearchFiltersDrawer
      filters={filters}
      onChange={(next) => {
        onChange(next);
        setFilters(next);
      }}
      onClose={vi.fn()}
      open
      resultCount={rows.length}
      rows={rows}
    />
  );
}

it("offers one weak spot depth at a time and recounts at the chosen threshold", () => {
  const onChange = vi.fn();
  render(<Drawer onChange={onChange} />);
  const tile = (top: number) =>
    screen.getByRole("button", {
      // The last digit is the number of matching keywords.
      name: (name) => name.replace(/\s?\d$/, "") === `Weak site in top ${top}`,
    });

  expect([3, 5, 10].map((top) => tile(top).textContent?.at(-1))).toEqual(["1", "1", "1"]);
  fireEvent.click(tile(3));
  fireEvent.click(tile(5));
  expect(tile(3)).toHaveAttribute("aria-pressed", "false");
  expect(tile(5)).toHaveAttribute("aria-pressed", "true");

  fireEvent.click(screen.getByRole("radio", { name: "150" }));
  expect([3, 5, 10].map((top) => tile(top).textContent?.at(-1))).toEqual(["1", "2", "2"]);

  fireEvent.click(tile(5));
  expect(onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ weakSpotThreshold: 150, weakSpotTop: null }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(screen.getByRole("radio", { name: "100" })).toBeChecked();
});
