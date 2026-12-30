// @vitest-environment jsdom
import { renderWithOnboardingMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { routerMock } from "@/tests/next-navigation";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OnboardingProjectOptions } from "./OnboardingProjectOptions";

const restore = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/cloud", () => ({ createCloudImportWorkspace: restore }));

it("names the import action directly without showing a More menu for one option", async () => {
  restore.mockResolvedValue("/cloud/import?ctx=onboard&project=prj_1");
  render(<OnboardingProjectOptions action={undefined} inline />);
  expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Load sample project" })).toBeNull();
  expect(restore).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Restore project" }));
  await waitFor(() =>
    expect(routerMock.push).toHaveBeenCalledWith("/cloud/import?ctx=onboard&project=prj_1", {
      scroll: true,
    }),
  );
});
it("offers sample data only when that action was supplied", async () => {
  const sample = vi.fn().mockResolvedValue({ destination: "/app/prj_sample" });
  render(<OnboardingProjectOptions action={sample} inline />);
  expect(screen.getByRole("button", { name: "Restore project" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Load sample project" }));
  await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/app/prj_sample"));
  expect(sample).toHaveBeenCalledOnce();
});
