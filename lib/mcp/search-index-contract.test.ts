import { buildProblemDetails } from "@/lib/api/responses";
import { describe, expect, it } from "vitest";
import { getMcpToolDefinitions } from "./definitions";
import { errorToolResult, restFailureToolError } from "./result";
import { searchIndexDescriptions, searchIndexToolSchemas } from "./search-index-contract";

describe("Page indexing canonical contract", () => {
  it("exposes the platform-property refusal as the tool error code", () => {
    const detail = "This operation requires a website property in Search Console.";
    const problem = {
      ...buildProblemDetails("validation_failed", detail, 400),
      code: "platform_property",
      type: "https://bisibility.com/problems/platform_property",
    };
    const result = errorToolResult(restFailureToolError(problem, 400));
    const error = { code: "platform_property", message: detail, status: 400 };
    expect(result).toMatchObject({ isError: true, structuredContent: { error } });
    expect(JSON.parse(result.content[0].text)).toMatchObject({ error });
  });
  it("keeps the maintained descriptions and schemas identical to the served contract", () => {
    const definitions = getMcpToolDefinitions();
    for (const [id, name] of [
      ["listSearchIndexSitemaps", "list_search_index_sitemaps"],
      ["getSearchIndexSitemap", "get_search_index_sitemap"],
      ["inspectSearchIndexUrls", "inspect_search_index_urls"],
    ] as const) {
      const definition = definitions.find((tool) => tool.name === name);
      expect(definition?.description).toBe(searchIndexDescriptions[id]);
      expect(definition?.inputSchema).toEqual(searchIndexToolSchemas[id]);
    }
  });
});
