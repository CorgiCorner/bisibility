import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  ActivationAction,
  ActivationLinkProvider,
  ActivationNotice,
  ActivationRefusal,
} from "./ActivationLink";

afterEach(cleanup);

describe("activation action beside a refusal", () => {
  it("renders nothing in a build without an activation surface", () => {
    render(<ActivationAction />);
    expect(screen.queryByTestId("activation-action")).toBeNull();
  });

  it("links to the activation surface the shell provides", () => {
    render(
      <ActivationLinkProvider href="/app/activate?project=p" label="Activate a plan">
        <ActivationAction />
      </ActivationLinkProvider>,
    );
    expect(screen.getByRole("link", { name: "Activate a plan" })).toHaveAttribute(
      "href",
      "/app/activate?project=p",
    );
  });
});

describe("refusal wrappers", () => {
  const provide = (node: ReactNode) =>
    render(
      <ActivationLinkProvider href="/app/activate?project=p" label="Activate a plan">
        {node}
      </ActivationLinkProvider>,
    );

  it("keeps a read-only notice plain unless activation would lift it", () => {
    provide(<ActivationNotice>Read only</ActivationNotice>);
    expect(screen.getByRole("status")).toHaveTextContent("Read only");
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    provide(<ActivationNotice activation>Activate first</ActivationNotice>);
    expect(screen.getByRole("link", { name: "Activate a plan" })).toBeVisible();
  });

  it("puts the activation action under a refusal message", () => {
    provide(<ActivationRefusal>Activate a paid plan to run this action.</ActivationRefusal>);
    expect(screen.getByText("Activate a paid plan to run this action.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Activate a plan" })).toBeVisible();
  });
});
