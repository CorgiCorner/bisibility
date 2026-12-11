import "server-only";

export type SignupFirstTouch = {
  source: string;
  medium: string;
  campaign: string;
};

export type CreatedAccountFacts = {
  channel: "organic" | "paid";
  firstTouch?: SignupFirstTouch;
};

/** Standalone account creation has no deployment-specific classification. */
export async function onUserCreated(
  _userId: string,
  _context: unknown,
): Promise<CreatedAccountFacts> {
  return { channel: "organic" };
}
