import type { ErrorEvent } from "@sentry/nextjs";

const INJECTED_PREFIXES = [
  // Scripts a browser or extension injects under the page origin, which the SDK then
  // normalizes to app:///. Application frames live under app:///_next/.
  "app:///executors/",
  "app:///frame_ant/",
  "chrome-extension://",
  "moz-extension://",
  "safari-extension://",
  "safari-web-extension://",
];

export function isInjectedScriptEvent(event: Partial<ErrorEvent>): boolean {
  return (
    event.exception?.values?.some((exception) =>
      exception.stacktrace?.frames?.some((frame) =>
        INJECTED_PREFIXES.some((prefix) => frame.filename?.startsWith(prefix)),
      ),
    ) ?? false
  );
}
