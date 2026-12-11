import { renderWithSharedMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InstanceAnnouncementBanner } from "./InstanceAnnouncementBanner";

describe("instance announcement banner", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sets data-scroll based on measured overflow without rendering a pause button", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(240);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(640);
    const { rerender } = render(
      <InstanceAnnouncementBanner
        announcement={{
          title: "Issue",
          message: "Very long announcement copy",
          href: "",
          linkLabel: "",
        }}
        defaultLinkLabel="Details"
      />,
    );
    expect(screen.getByRole("status")).toHaveAttribute("data-scroll", "true");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(120);
    rerender(
      <InstanceAnnouncementBanner
        announcement={{ title: "Issue", message: "Short", href: "", linkLabel: "" }}
        defaultLinkLabel="Details"
      />,
    );
    expect(screen.getByRole("status")).toHaveAttribute("data-scroll", "false");
  });

  it("lets keyboard users focus the message region before its controls", async () => {
    const user = userEvent.setup();
    render(
      <InstanceAnnouncementBanner
        announcement={{ title: "Issue", message: "Investigating", href: "", linkLabel: "" }}
        defaultLinkLabel="Details"
      />,
    );
    await user.tab();
    expect(screen.getByRole("region", { name: "Issue" })).toHaveFocus();
  });
  it("does not render a pause or resume scrolling button", () => {
    render(
      <InstanceAnnouncementBanner
        announcement={{ title: "Issue", message: "Investigating", href: "", linkLabel: "" }}
        defaultLinkLabel="Details"
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
  it("renders administrator text as escaped content and supplies a localized link fallback", () => {
    const { container } = render(
      <InstanceAnnouncementBanner
        announcement={{
          title: "<script>test</script>",
          message: "<img onerror=alert(1)>",
          href: "https://status.example.com",
          linkLabel: "",
        }}
        defaultLinkLabel="Details"
      />,
    );
    expect(container.querySelector("script, img")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("<img onerror=alert(1)>");
    expect(screen.getByRole("link", { name: "Details" })).toHaveAttribute(
      "href",
      "https://status.example.com",
    );
  });
  it("supports a banner without a link", () => {
    render(
      <InstanceAnnouncementBanner
        announcement={{ title: "Issue", message: "Investigating", href: "", linkLabel: "" }}
        defaultLinkLabel="Details"
      />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps the mobile marquee copy decorative and the link outside the moving text", () => {
    const { container } = render(
      <InstanceAnnouncementBanner
        announcement={{
          title: "Issue",
          message: "Investigating delays",
          href: "https://status.example.com",
          linkLabel: "Status",
        }}
        defaultLinkLabel="Details"
      />,
    );
    const track = container.querySelector(".bv-marquee-track");
    expect(track?.children).toHaveLength(2);
    expect(track?.lastElementChild).toHaveAttribute("aria-hidden", "true");
    expect(track).not.toContainElement(screen.getByRole("link", { name: "Status" }));
  });
});
