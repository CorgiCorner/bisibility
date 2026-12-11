import { deriveOnboardingWebsite } from "@/app/(regional)/onboarding/actions";
import { createProject } from "@/lib/actions/project";
import { acceptInvite } from "@/lib/actions/team";
import { createProjectRecord } from "@/lib/api/project-service";
import { createProjectForUser } from "@/lib/api/projects";
import { AuthorizationError } from "@/lib/auth/authorize";
import type { Role } from "@/lib/generated/prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const prisma = {
    $transaction: vi.fn(),
    invite: { findUnique: vi.fn() },
    project: { count: vi.fn(), create: vi.fn() },
    user: { findUnique: vi.fn() },
  };
  return {
    ensureProjectSpendingBudget: vi.fn(),
    prisma,
    recordAppAction: vi.fn(),
    requireSession: vi.fn(),
    revalidatePath: vi.fn(),
    writeAudit: vi.fn(),
    writeAuditFailure: vi.fn(() => Promise.resolve({ id: "audit_failure_1" })),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/activity/app-mutation", () => ({ recordAppAction: mocks.recordAppAction }));
vi.mock("@/lib/auth/audit", () => ({
  requiredPublicAuditId: (value: string) => value,
  writeAudit: mocks.writeAudit,
  writeAuditFailure: mocks.writeAuditFailure,
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.requireSession }));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/metering/project-budget-bootstrap", () => ({
  ensureProjectSpendingBudget: mocks.ensureProjectSpendingBudget,
}));

const ids = {
  owner: "usr_zyxwvutsrqponmlkjihgfedc",
  project: "prj_abcdefghijklmnopqrstuvwx",
  viewer: "usr_abcdefghijklmnopqrstuvwx",
};

const ownerRecord = {
  deactivatedAt: null,
  email: "owner@example.com",
  emailVerified: true,
  id: "owner_db",
  isInstanceAdmin: true,
  memberships: [{ project: { ownerId: "owner_db", publicId: ids.project }, role: "owner" }],
  role: "owner" as Role,
  twoFactorEnabled: true,
};

function stubEditableDemo() {
  for (const [key, value] of Object.entries({
    DEMO_MODE: "editable",
    DEMO_OWNER_ID: ids.owner,
    DEMO_PROJECT_ID: ids.project,
    DEMO_USER_ID: ids.viewer,
  })) {
    vi.stubEnv(key, value);
  }
}

function mockSessionActor(id: string, role: Role) {
  mocks.requireSession.mockResolvedValue({ user: { email: `${role}@example.com`, id } });
  mocks.prisma.user.findUnique.mockImplementation(
    ({ where }: { where: { id?: string; publicId?: string } }) => {
      if (where.publicId === ids.owner) return Promise.resolve(ownerRecord);
      if (where.id === id) {
        return Promise.resolve({
          id,
          memberships: [{ projectId: "project_demo", role }],
          role,
        });
      }
      return Promise.resolve(null);
    },
  );
}

function personalCreateContext(userId: string, role: Role) {
  const req = new Request("https://demo.example.com/api/v1/projects", {
    body: JSON.stringify({ domain: "example.com", name: "Rogue" }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  return {
    auth: {
      kind: "personal_token" as const,
      memberships: [{ projectId: "project_demo", role }],
      token: {
        id: "oauth:test",
        name: "MCP OAuth",
        prefix: "oauth",
        publicId: null,
        scopes: ["read", "write"] as const,
        userId,
      },
      user: {
        email: `${role}@example.com`,
        id: userId,
        name: role,
        publicId: role === "owner" ? ids.owner : ids.viewer,
        role,
      },
    },
    headers: new Headers(),
    instance: "urn:bisibility:api:v1:/projects",
    method: "POST",
    path: ["projects"],
    req,
    url: new URL(req.url),
  };
}

describe("project creation and demo viewer membership boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.$transaction.mockImplementation((callback: (tx: typeof mocks.prisma) => unknown) =>
      callback(mocks.prisma),
    );
    mocks.prisma.project.count.mockResolvedValue(1);
    mocks.prisma.project.create.mockImplementation(({ data }) =>
      Promise.resolve({
        createdAt: new Date("2026-12-07T12:00:00.000Z"),
        domain: data.domain,
        id: "project_new",
        isSample: false,
        name: data.name,
        ownerId: data.ownerId,
        publicId: data.publicId,
        trackingScope: data.trackingScope,
        updatedAt: new Date("2026-12-07T12:00:00.000Z"),
        writeMode: "active",
      }),
    );
    mocks.writeAudit.mockResolvedValue({ id: "audit_1" });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("blocks the editable demo Viewer from creating projects through server actions, API, or invite acceptance", async () => {
    stubEditableDemo();
    mockSessionActor("viewer_db", "viewer");

    await expect(createProject({ domain: "example.com", name: "Rogue" })).rejects.toBeInstanceOf(
      AuthorizationError,
    );
    await expect(
      deriveOnboardingWebsite({ website: "https://example.com" }),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(
      createProjectForUser(personalCreateContext("viewer_db", "viewer")),
    ).rejects.toBeInstanceOf(AuthorizationError);
    await expect(acceptInvite({ token: "a".repeat(32) })).rejects.toBeInstanceOf(
      AuthorizationError,
    );

    expect(mocks.prisma.project.create).not.toHaveBeenCalled();
    expect(mocks.prisma.invite.findUnique).not.toHaveBeenCalled();
  });

  it("blocks non-owner project creation in editable demo even if called directly on the shared writer", async () => {
    stubEditableDemo();
    mockSessionActor("viewer_db", "member");

    await expect(
      createProjectRecord(
        { domain: "example.com", name: "Rogue", trackingScope: "country" },
        "viewer_db",
      ),
    ).rejects.toBeInstanceOf(AuthorizationError);
    expect(mocks.prisma.project.create).not.toHaveBeenCalled();
  });

  it("blocks all project creation in legacy read-only demo mode", async () => {
    for (const [key, value] of Object.entries({
      READ_ONLY_DEMO: "1",
      DEMO_PROJECT_ID: ids.project,
      DEMO_USER_ID: ids.viewer,
    })) {
      vi.stubEnv(key, value);
    }
    mockSessionActor("viewer_db", "owner");

    await expect(
      createProjectRecord(
        { domain: "example.com", name: "Rogue", trackingScope: "country" },
        "viewer_db",
      ),
    ).rejects.toBeInstanceOf(AuthorizationError);
    expect(mocks.prisma.project.create).not.toHaveBeenCalled();
  });

  it("allows the verified editable demo Owner to create a project", async () => {
    stubEditableDemo();
    mockSessionActor(ownerRecord.id, "owner");

    await expect(
      createProject({ domain: "example.com", name: "Demo Extra" }),
    ).resolves.toMatchObject({ domain: "example.com", name: "Demo Extra" });
    expect(mocks.prisma.project.create).toHaveBeenCalledOnce();
  });

  it.each(["viewer", "auditor"] as const)(
    "blocks non-demo global %s accounts from creating projects",
    async (role) => {
      mockSessionActor("user_limited", role);

      await expect(
        createProject({ domain: "example.com", name: "Blocked" }),
      ).rejects.toBeInstanceOf(AuthorizationError);
      await expect(
        deriveOnboardingWebsite({ website: "https://example.com" }),
      ).rejects.toBeInstanceOf(AuthorizationError);
      await expect(
        createProjectForUser(personalCreateContext("user_limited", role)),
      ).rejects.toBeInstanceOf(AuthorizationError);

      expect(mocks.prisma.project.create).not.toHaveBeenCalled();
    },
  );
});
