import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/runtime-env.generated", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

import { AUTH_URL, auth, MCP_RESOURCE_URL } from "./auth";

type OauthProviderPlugin = {
  id?: string;
  options?: {
    resources?: string[];
    clientRegistrationDefaultResources?: string[];
    clientRegistrationDefaultApplicationType?: string;
    silenceWarnings?: unknown;
  };
};

function oauthProviderOptions() {
  const plugins = (auth.options as { plugins?: OauthProviderPlugin[] }).plugins ?? [];
  const plugin = plugins.find((candidate) => candidate.id === "oauth-provider");
  if (!plugin?.options) throw new Error("The OAuth provider plugin is not configured.");
  return plugin.options;
}

describe("OAuth provider audiences", () => {
  it("installs the consent scope guard after provider query-signature verification", () => {
    const plugins = (auth.options as { plugins?: OauthProviderPlugin[] }).plugins ?? [];
    const legacy = plugins.findIndex((plugin) => plugin.id === "legacy-oauth-resource");
    const provider = plugins.findIndex((plugin) => plugin.id === "oauth-provider");
    const guard = plugins.findIndex((plugin) => plugin.id === "oauth-consent-scope-guard");
    expect(legacy).toBeGreaterThanOrEqual(0);
    expect(provider).toBeGreaterThan(legacy);
    expect(guard).toBeGreaterThan(provider);
  });

  it("accepts exactly one resource, so a grant cannot be redeemed for another audience", () => {
    expect(oauthProviderOptions().resources).toEqual([MCP_RESOURCE_URL]);
    expect(oauthProviderOptions().clientRegistrationDefaultResources).toEqual([MCP_RESOURCE_URL]);
    expect(oauthProviderOptions().clientRegistrationDefaultApplicationType).toBe("infer");
  });

  it("does not set the removed discovery warning override", () => {
    expect(oauthProviderOptions().silenceWarnings).toBeUndefined();
  });

  it("does not accept the authorization server itself as a resource", () => {
    expect(oauthProviderOptions().resources).not.toContain(AUTH_URL);
  });

  it("keeps the MCP resource distinct from the authorization server", () => {
    expect(MCP_RESOURCE_URL).not.toBe(AUTH_URL);
  });
});
