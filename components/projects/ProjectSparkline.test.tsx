import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectSparkline } from "./ProjectSparkline";

describe("ProjectSparkline", () => {
  it("renders straight segments with a uniform stroke and an HTML endpoint", () => {
    const { container } = render(<ProjectSparkline values={[5, 15, 10]} />);

    const line = container.querySelector('path[fill="none"]');
    expect(line).toHaveAttribute("d", "M 2.5,24.5 L 60.0,3.5 L 117.5,14.0");
    expect(line).toHaveAttribute("vector-effect", "non-scaling-stroke");
    expect(line).toHaveAttribute("stroke-width", "1.5");
    expect(line).toHaveAttribute("stroke-linecap", "round");
    expect(line).toHaveAttribute("stroke-linejoin", "round");
    expect(container.querySelector("svg circle")).toBeNull();
    expect(container.querySelector("svg + span")).toHaveAttribute("aria-hidden", "true");
  });

  it("positions the Domain Rating endpoint near the middle of the plot", () => {
    const { container } = render(<ProjectSparkline bounds={[0, 100]} values={[19, 19, 18]} />);

    expect(container.querySelector('path[fill="none"]')).toHaveAttribute(
      "d",
      "M 2.5,12.9 L 60.0,12.9 L 117.5,15.1",
    );
    expect(container.querySelector("svg + span")).toHaveStyle({ top: "15.1px" });
  });
});
