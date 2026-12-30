const RETURN_PARAM = "domainConnect";
const PROVIDER_PARAMS = ["error", "error_description", "error_uri", "state"];

/** Waits before each check after a return. DNS providers publish a new record within seconds. */
export const DOMAIN_CONNECT_CHECK_DELAYS_MS: readonly number[] = [0, 3_000, 5_000, 8_000, 12_000];

export type DomainConnectReturn = "applied" | "cancelled";

export function readDomainConnectReturn(href: string): DomainConnectReturn | null {
  const params = new URL(href).searchParams;
  if (params.get(RETURN_PARAM) !== "returned") return null;
  return params.has("error") ? "cancelled" : "applied";
}

/** Reads the return marker once and removes it, so a reload does not start the checks again. */
export function takeDomainConnectReturn(): DomainConnectReturn | null {
  const outcome = readDomainConnectReturn(window.location.href);
  if (!outcome) return null;
  const url = new URL(window.location.href);
  for (const name of [RETURN_PARAM, ...PROVIDER_PARAMS]) url.searchParams.delete(name);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  return outcome;
}
