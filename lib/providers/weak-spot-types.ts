import type { ProviderCredentials, SerpRankInput } from "./types";

/** One live desktop Google page of ten organic results for one keyword and market. */
export type OrganicTopInput = Pick<
  SerpRankInput,
  "attribution" | "deadlineAtMs" | "keyword" | "location" | "signal" | "tag"
>;

export type OrganicTopRow = {
  /** Null when the result link was a redirect that could not be resolved. */
  domain: string | null;
  position: number;
  title: string | null;
  url: string | null;
};

export type OrganicTopResult = { costCents: number; rows: OrganicTopRow[] };

export type DomainRanksInput = { tag?: string; targets: readonly string[] };

/** A target that is absent from `ranks` has no known rank. A rank of zero is a real value. */
export type DomainRanksResult = { costCents: number; ranks: Map<string, number> };

export type WeakSpotMethods = {
  fetchDomainRanks?(
    credentials: ProviderCredentials,
    input: DomainRanksInput,
  ): Promise<DomainRanksResult>;
  /** False for a keyword that `fetchOrganicTop` refuses, such as one with a search operator. */
  supportsOrganicTop?(input: Pick<OrganicTopInput, "keyword" | "location">): boolean;
  fetchOrganicTop?(
    credentials: ProviderCredentials,
    input: OrganicTopInput,
  ): Promise<OrganicTopResult>;
};
