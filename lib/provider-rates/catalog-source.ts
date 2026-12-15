import { createCatalog, serpapi } from "@usagekit/providers";
import { withExtendedDataForSeoPricing } from "./dataforseo-extended-module";
import { createDataForSeoLocalModule } from "./dataforseo-finder-module";
import { withResolvedOrganicPricing } from "./dataforseo-organic-module";

/** Resolved DataForSEO provider module including extended pricing endpoints. */
export const dataForSeoProviderModule = withExtendedDataForSeoPricing(
  withResolvedOrganicPricing(createDataForSeoLocalModule()),
);

/** Shared immutable provider definitions for browser estimates and server admission. */
export const nativeProviderCatalog = createCatalog({
  providers: [dataForSeoProviderModule, serpapi],
  enabled: ["dataforseo", "serpapi"],
});
