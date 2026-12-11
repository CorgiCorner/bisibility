import { ProjectDetailsCard } from "@/components/settings/general/ProjectDetailsCard";
import {
  generalSettingsFeatureTestMessages,
  renderWithFeatureMessages,
} from "@/i18n/test-support/render-with-feature-messages";
import { routerMock } from "@/tests/next-navigation";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const project = {
  domain: "example.com",
  name: "Example",
  projectId: "prj_7Kd2Qf9m",
};

function render(ui: ReactElement) {
  return renderWithFeatureMessages(ui, { messages: generalSettingsFeatureTestMessages });
}

describe("ProjectDetailsCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps Save disabled until the project name is dirty, then uses the audited action", async () => {
    const user = userEvent.setup();
    const requestDomainChange = vi.fn().mockResolvedValue(undefined);
    const updateProject = vi.fn().mockResolvedValue({ name: "Example Labs" });
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={requestDomainChange}
        updateProject={updateProject}
      />,
    );

    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    expect(screen.getByText("Name, domain, and ID for this project.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Project name"));
    await user.type(screen.getByLabelText("Project name"), "Example Labs");
    expect(save).toBeEnabled();

    await user.click(save);

    await waitFor(() =>
      expect(updateProject).toHaveBeenCalledWith({
        name: "Example Labs",
        projectId: "prj_7Kd2Qf9m",
      }),
    );
    expect(await screen.findByText("Saved")).toBeVisible();
    expect(routerMock.refresh).toHaveBeenCalledOnce();
  });

  it("renders a scoped project-name validation message instead of Zod's default English", async () => {
    const user = userEvent.setup();
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={vi.fn()}
        updateProject={vi.fn()}
      />,
    );

    await user.clear(screen.getByLabelText("Project name"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Enter a project name.")).toBeVisible();
    expect(screen.queryByText(/Too small/i)).not.toBeInTheDocument();
  });

  it("renders the wired domain confirmation action separately from the name action", async () => {
    const user = userEvent.setup();
    const requestDomainChange = vi.fn().mockResolvedValue(undefined);
    const updateProject = vi.fn();
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={requestDomainChange}
        updateProject={updateProject}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Change domain" }));

    const dialog = screen.getByRole("dialog", { name: "Confirm a new project domain" });
    expect(dialog).toHaveTextContent("Updates which domain this project tracks in new checks.");
    expect(dialog).toHaveTextContent("Best for projects without data yet");
    expect(dialog).toHaveTextContent(
      "If this project already has history, create a new project instead so old and new domains don't mix.",
    );
    expect(screen.getByRole("link", { name: "Create a new project" })).toHaveAttribute(
      "href",
      "/onboarding?new=1",
    );
    expect(dialog).toHaveTextContent(
      "Past checks stay unchanged. New checks match the new domain and its subdomains.",
    );
    expect(dialog).toHaveTextContent(
      "Past competitor results stay tied to the old domain; new checks compare against the new one.",
    );
    const docsLink = screen.getByRole("link", { name: "How domain changes affect history" });
    expect(docsLink).toHaveAttribute("href", "https://bisibility.com/docs/guides/project-domain");
    expect(docsLink).toHaveAttribute("target", "_blank");
    expect(dialog).not.toHaveTextContent("Stop at first match");
    expect(dialog).toHaveTextContent("Type example.com to confirm");
    expect(screen.getByRole("button", { name: "Confirm domain change" })).toBeDisabled();
    expect(updateProject).not.toHaveBeenCalled();
  });

  it("keeps domain-change consequences inside the confirmation modal", () => {
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={vi.fn()}
        updateProject={vi.fn()}
      />,
    );

    expect(screen.queryByText("The domain confirmation says")).not.toBeInTheDocument();
  });

  it("keeps focus in the confirmation dialog and returns it after Escape", async () => {
    const user = userEvent.setup();
    const requestDomainChange = vi.fn().mockResolvedValue(undefined);
    const updateProject = vi.fn();
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={requestDomainChange}
        updateProject={updateProject}
      />,
    );

    const changeDomain = screen.getByRole("button", { name: "Change domain" });
    await user.click(changeDomain);
    expect(screen.getByRole("button", { name: "Close modal" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Close modal" })).toHaveFocus();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(changeDomain).toHaveFocus();
  });

  it("passes a confirmed domain request only through the supplied boundary action", async () => {
    const user = userEvent.setup();
    const requestDomainChange = vi.fn().mockResolvedValue(undefined);
    const updateProject = vi.fn();
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={requestDomainChange}
        updateProject={updateProject}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Change domain" }));
    await user.clear(screen.getByLabelText("New domain"));
    await user.type(screen.getByLabelText("New domain"), "next.example.com");
    expect(screen.getByRole("button", { name: "Confirm domain change" })).toBeDisabled();
    const confirmation = screen.getByLabelText("Type example.com to confirm");
    await user.type(confirmation, "wrong.example.com");
    expect(screen.getByRole("button", { name: "Confirm domain change" })).toBeDisabled();
    await user.clear(confirmation);
    await user.type(confirmation, "example.com");
    await user.click(screen.getByRole("button", { name: "Confirm domain change" }));

    await waitFor(() =>
      expect(requestDomainChange).toHaveBeenCalledWith({
        confirmationDomain: "example.com",
        newDomain: "next.example.com",
        projectId: "prj_7Kd2Qf9m",
      }),
    );
    expect(updateProject).not.toHaveBeenCalled();
  });

  it("renders a scoped domain validation message instead of the schema's default copy", async () => {
    const user = userEvent.setup();
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={vi.fn()}
        updateProject={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Change domain" }));
    await user.clear(screen.getByLabelText("New domain"));
    await user.type(screen.getByLabelText("New domain"), "not a domain");

    expect(screen.getByText("Enter a domain such as example.com.")).toBeVisible();
    expect(screen.queryByText(/Invalid input/i)).not.toBeInTheDocument();
  });

  it("renders the scoped maximum-domain validation message", async () => {
    const user = userEvent.setup();
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={vi.fn()}
        updateProject={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Change domain" }));
    await user.clear(screen.getByLabelText("New domain"));
    await user.type(screen.getByLabelText("New domain"), `${"a".repeat(250)}.com`);

    expect(screen.getByText("Domains can be at most 253 characters.")).toBeVisible();
  });

  it("preserves a rejected domain-change action message for a syntactically valid domain", async () => {
    const user = userEvent.setup();
    const requestDomainChange = vi
      .fn()
      .mockRejectedValue(new Error("Project ownership changed. Refresh and try again."));
    render(
      <ProjectDetailsCard
        canEdit
        project={project}
        requestDomainChange={requestDomainChange}
        updateProject={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Change domain" }));
    await user.clear(screen.getByLabelText("New domain"));
    await user.type(screen.getByLabelText("New domain"), "next.example.com");
    await user.type(screen.getByLabelText("Type example.com to confirm"), "example.com");
    await user.click(screen.getByRole("button", { name: "Confirm domain change" }));

    await waitFor(() => expect(requestDomainChange).toHaveBeenCalledOnce());
    expect(screen.getByText("Project ownership changed. Refresh and try again.")).toBeVisible();
    expect(screen.queryByText("Enter a domain such as example.com.")).not.toBeInTheDocument();
  });

  it("allows setting the first domain only while the confirmation stays blank", async () => {
    const user = userEvent.setup();
    const requestDomainChange = vi.fn().mockResolvedValue(undefined);
    const updateProject = vi.fn();
    render(
      <ProjectDetailsCard
        canEdit
        project={{ ...project, domain: null }}
        requestDomainChange={requestDomainChange}
        updateProject={updateProject}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Change domain" }));
    const confirmation = screen.getByLabelText("Leave confirmation blank to set the first domain");
    await user.type(screen.getByLabelText("New domain"), "first.example.com");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm domain change" })).toBeEnabled(),
    );

    await user.type(confirmation, "example.com");
    expect(screen.getByRole("button", { name: "Confirm domain change" })).toBeDisabled();
    await user.clear(confirmation);
    await user.click(screen.getByRole("button", { name: "Confirm domain change" }));

    await waitFor(() =>
      expect(requestDomainChange).toHaveBeenCalledWith({
        confirmationDomain: "",
        newDomain: "first.example.com",
        projectId: "prj_7Kd2Qf9m",
      }),
    );
    expect(updateProject).not.toHaveBeenCalled();
  });

  it("shows domain and name as plain text without Save or Change domain", () => {
    render(
      <ProjectDetailsCard
        canEdit={false}
        project={project}
        requestDomainChange={vi.fn()}
        updateProject={vi.fn()}
      />,
    );

    expect(screen.getByText("Read-only")).toBeInTheDocument();
    expect(screen.getByText("Example")).toBeInTheDocument();
    expect(screen.getByText("example.com")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change domain" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Project name")).not.toBeInTheDocument();
  });
});
