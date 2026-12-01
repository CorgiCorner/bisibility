export const ACTIVATION_REQUIRED_DETAIL = "Activate a paid plan to run this action.";

/**
 * Neutral denial for a paid operation that is unavailable for a project.
 * Each transport maps the denial reason to its own response.
 */
export class OperationAccessDeniedError extends Error {
  readonly subscriptionRequired: boolean;

  readonly reason?: "activation_required";

  constructor(options: { subscriptionRequired?: boolean; reason?: "activation_required" } = {}) {
    super("This operation is unavailable for this project.");
    this.name = "OperationAccessDeniedError";
    this.subscriptionRequired = options.subscriptionRequired === true;
    if (options.reason) this.reason = options.reason;
  }
}

export function isActivationRequiredError(
  error: unknown,
): error is OperationAccessDeniedError & { reason: "activation_required" } {
  return isOperationAccessDeniedError(error) && error.reason === "activation_required";
}

export function isOperationAccessDeniedError(error: unknown): error is OperationAccessDeniedError {
  return error instanceof OperationAccessDeniedError;
}

/**
 * Settles a request check to its activation refusal, or null when it passes. Any other failure
 * propagates, so a caller can still serve stored data and refuse only work that needs a request.
 */
export async function activationRefusalOf(
  check: Promise<unknown>,
): Promise<(OperationAccessDeniedError & { reason: "activation_required" }) | null> {
  try {
    await check;
    return null;
  } catch (error) {
    if (isActivationRequiredError(error)) return error;
    throw error;
  }
}
