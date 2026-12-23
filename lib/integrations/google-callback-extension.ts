/** Consents that a deployment-specific flow started; null leaves the callback to the web flow. */
export async function handleGoogleCallbackExtension(_request: Request): Promise<Response | null> {
  return null;
}
