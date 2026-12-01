import { describe, expect, it, vi } from "vitest";
import { listProjectBillingConnections } from "./project-billing-connections";

const mocks = vi.hoisted(() => ({
  requireReadableProject: vi.fn(),
  findConnections: vi.fn(),
}));
vi.mock("./_auth", () => ({ requireReadableProject: mocks.requireReadableProject }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { providerConnection: { findMany: mocks.findConnections } },
}));

describe("Usage billing connections", () => {
  it("reads only project-scoped identities and classifies catalog providers", async () => {
    mocks.requireReadableProject.mockResolvedValueOnce({ project: { id: "project_1" } });
    mocks.findConnections.mockResolvedValueOnce([
      { publicId: "c1", provider: "serpapi", credentialSource: "hosted" },
      { publicId: "c2", provider: "gsc", credentialSource: "own" },
      { publicId: "c3", provider: "unknown", credentialSource: "own" },
    ]);
    await expect(listProjectBillingConnections("prj_1")).resolves.toEqual([
      {
        connectionId: "c1",
        providerId: "serpapi",
        label: "SerpApi",
        credentialSource: "hosted",
        billable: true,
      },
      {
        connectionId: "c2",
        providerId: "gsc",
        label: "Google Search Console",
        credentialSource: "own",
        billable: false,
      },
    ]);
    expect(mocks.requireReadableProject).toHaveBeenCalledWith("prj_1");
    expect(mocks.findConnections).toHaveBeenCalledExactlyOnceWith({
      where: { projectId: "project_1" },
      orderBy: [{ kind: "asc" }, { enabled: "desc" }, { priority: "asc" }, { provider: "asc" }],
      select: { publicId: true, provider: true, credentialSource: true },
    });
  });
});
