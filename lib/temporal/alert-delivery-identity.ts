import { isPublicIdOfType } from "../db/public-id";

export type OwnedAlertInput = { alertId: string; deliveryClaimToken: string };

export function requireDeliveryPublicId(value: string | null, prefix: "al" | "alr" | "kw" | "prj") {
  if (!value || !isPublicIdOfType(value, prefix)) {
    throw new Error(`Alert delivery requires a v3 ${prefix} public ID.`);
  }
  return value;
}
