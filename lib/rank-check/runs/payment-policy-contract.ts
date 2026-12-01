import type { SerpDepth } from "@/lib/serp/constants";

export type RankReservationTarget = {
  keywordId: string;
  cost: number | null;
  depth: SerpDepth;
  perReadCost?: number | null;
  reads?: number;
};
export type RankPaymentTarget = {
  keywordId: string;
  /** Provider cost of one read. */
  cost: number | null;
  quantity: number;
  /** Absent means one read, so a consent sealed before this field still re-quotes. */
  reads?: number;
};
export type RankPaymentPolicy = { authority: string; prices: Record<string, string> };
