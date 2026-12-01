import { createCatalog, serpapi } from "@usagekit/providers";
import { createDataForSeoLocalModule } from "./dataforseo-finder-module";
import { withResolvedOrganicPricing } from "./dataforseo-organic-module";

/** Shared immutable provider definitions for browser estimates and server admission. */
export const nativeProviderCatalog = createCatalog({
  providers: [withResolvedOrganicPricing(createDataForSeoLocalModule()), serpapi],
  enabled: ["dataforseo", "serpapi"],
});
