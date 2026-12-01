import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { ActivationLinkProvider } from "@/components/shell/ActivationLink";
import en from "@/messages/core/en/project-ai-research.json";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { AiCatalogNotice } from "./AiCatalogNotice";
import { failureMessage } from "./ai-research-failure-copy";

function notice(
  mode: "prompt" | "visibility",
  reason?: "no_source" | "activation_required",
  onRetry?: () => void,
  activation: { href: string; label: string } | null = null,
) {
  return render(
    <ActivationLinkProvider href={activation?.href ?? null} label={activation?.label ?? ""}>
      <FeatureMessagesProvider locale="en" timeZone="UTC" messages={en}>
        <AiCatalogNotice projectId="prj_fixture" mode={mode} reason={reason} onRetry={onRetry} />
      </FeatureMessagesProvider>
    </ActivationLinkProvider>,
  );
}

describe("module-specific catalog guidance", () => {
  it("offers connection setup instead of claiming available provider presets without credentials", () => {
    notice("visibility", "no_source");
    expect(screen.getByRole("alert")).toHaveTextContent("Connect DataForSEO in Providers");
    expect(screen.getByRole("alert")).not.toHaveTextContent("mini/nano");
    expect(screen.getByRole("link", { name: "Open Providers" })).toHaveAttribute(
      "href",
      "/app/prj_fixture/providers",
    );
  });
  it("keeps AI Visibility guidance relevant and exposes coverage details on hover", async () => {
    const user = userEvent.setup();
    notice("visibility");
    expect(screen.getByRole("alert")).toHaveTextContent("ChatGPT for the United States in English");
    expect(screen.getByRole("alert")).not.toHaveTextContent("mini/nano");
    expect(screen.queryByRole("tooltip")).toBeNull();
    await user.hover(screen.getByRole("button", { name: "About available AI settings" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Other countries, languages and platforms require the live catalog.",
    );
  });
  it("keeps the approved prompt preset selectable and exposes pricing limits on keyboard focus", async () => {
    const user = userEvent.setup();
    notice("prompt");
    expect(screen.getByRole("alert")).toHaveTextContent("quick check with GPT-4.1 mini and nano");
    expect(screen.getByRole("alert")).not.toHaveTextContent("United States");
    await user.tab();
    expect(screen.getByRole("button", { name: "About available AI settings" })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Other settings need a new price check",
    );
  });
  it.each(["prompt", "visibility"] as const)(
    "asks for a paid plan instead of offering a %s catalog retry that would be refused again",
    (mode) => {
      notice(mode, "activation_required", () => undefined);
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Activate a paid plan to run this action.",
      );
      expect(screen.getByRole("alert")).not.toHaveTextContent("mini/nano");
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
      expect(screen.queryByRole("link")).toBeNull();
    },
  );

  it("leads an activation refusal to the activation surface instead of a dead end", () => {
    notice("prompt", "activation_required", undefined, {
      href: "/app/activate?project=prj_fixture",
      label: "Activate a plan",
    });
    expect(screen.getByRole("link", { name: "Activate a plan" })).toHaveAttribute(
      "href",
      "/app/activate?project=prj_fixture",
    );
  });
});

describe("research failure copy", () => {
  it("names paid plan activation for a refused research request", () => {
    const t = createTranslator({ locale: "en", messages: en, namespace: "projectAiResearch" });
    expect(failureMessage("activation_required", t)).toBe(
      "Activate a paid plan to run this action.",
    );
  });
});
