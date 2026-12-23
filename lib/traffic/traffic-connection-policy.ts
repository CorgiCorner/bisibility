import { parseGscProperty } from "@/lib/providers/analytics/gsc-property";

export type TrafficConnectionSkip = {
  provider: string;
  reason:
    | "activation_required"
    | "needs_reauth"
    | "no_capability"
    | "platform_property"
    | "rate_limited";
};

export function hasPlatformProperty(provider: string, login: string | undefined) {
  return provider === "gsc" && parseGscProperty(login ?? "", true)?.kind === "platform";
}
