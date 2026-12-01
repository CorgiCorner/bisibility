import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { ProviderCostFeature } from "@/lib/generated/prisma/client";
import {
  LEGACY_PROVIDER_INSTANCE_SLUG_SETTING_KEY,
  PROVIDER_INSTANCE_SLUG_SETTING_KEY,
  parseProviderInstanceSlug,
} from "@/lib/instance-setting-definitions";
import type { ProviderCredential } from "./surface";

const DEFAULT_INSTANCE_SLUG = "bisibility";
const INSTANCE_SLUG_CACHE_MS = 60_000;
const MAX_TAG_LENGTH = 255;
const SECOND_READ_SUFFIX = ";r=2";
const MAX_INSTANCE_SLUG_LENGTH = 48;
const MAX_PROJECT_ID_LENGTH = 64;
const MIN_NON_KEY_VALUE_LENGTH = 1;

export const PROVIDER_REQUEST_SOURCES = ["app", "worker", "api", "cli", "mcp", "sdk"] as const;
export type ProviderRequestSource = (typeof PROVIDER_REQUEST_SOURCES)[number];

import { PROVIDER_REQUEST_FEATURES } from "./request-features";

export { PROVIDER_REQUEST_FEATURES };
export const PROVIDER_REQUEST_TRIGGERS = ["manual", "scheduled"] as const;
export type ProviderRequestTrigger = (typeof PROVIDER_REQUEST_TRIGGERS)[number];
export const PROVIDER_CREDENTIAL_SOURCES = ["own", "hosted"] as const;
export type ProviderCredentialSource = (typeof PROVIDER_CREDENTIAL_SOURCES)[number];

export type ProviderRequestContext = Readonly<{
  correlationId: string;
  feature: ProviderCostFeature;
  projectId: string;
  source: ProviderRequestSource;
  trigger: ProviderRequestTrigger;
}>;

export type ProviderRequestAttribution = Readonly<{
  context: ProviderRequestContext;
  credential?: ProviderCredential;
  tag: string;
}>;

type BuildProviderTagInput = {
  context: ProviderRequestContext;
  // Optional credential-source attribution; omitted keeps the legacy tag byte-for-byte.
  credentialSource?: ProviderCredentialSource;
  instanceSlug: string | null | undefined;
  // Second read only. Omitted keeps the first-read tag byte-for-byte.
  read?: 2;
  stage?: string;
};

function sanitizedIdentifier(value: unknown, field: string, maxLength: number) {
  if (typeof value !== "string") throw new Error(`Provider request ${field} must be a string.`);
  const normalized = value
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!normalized) throw new Error(`Provider request ${field} must not be empty.`);
  return normalized.slice(0, maxLength);
}

function correlationId(value: unknown) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Provider request correlationId must not be empty.");
  }
  if (!/^[a-zA-Z0-9._:-]+$/.test(value)) {
    throw new Error("Provider request correlationId contains unsupported characters.");
  }
  return value;
}

function byteLength(value: string) {
  return Buffer.byteLength(value, "utf8");
}

function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new Error(`Provider request ${field} is invalid.`);
  }
  return value as T;
}

export function providerStage(value?: string) {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "demo") return "demo";
  if (normalized === "prod" || normalized === "production") return "prod";
  if (normalized === "stage" || normalized === "staging") return "stage";
  return "dev";
}

export function deploymentProviderStage(env: Record<string, string | undefined> = process.env) {
  if (
    env.DEMO_MODE === "editable" ||
    env.READ_ONLY_DEMO === "1" ||
    env.TEMPORAL_NAMESPACE === "bisibility-demo"
  )
    return "demo";
  return providerStage(env.DEPLOYMENT_ENV ?? env.NODE_ENV);
}

function normalizedContext(context: ProviderRequestContext): ProviderRequestContext {
  if (!context || typeof context !== "object") {
    throw new Error("Provider request context is required.");
  }
  const expectedKeys = ["correlationId", "feature", "projectId", "source", "trigger"];
  const actualKeys = Object.keys(context);
  if (
    actualKeys.length !== expectedKeys.length ||
    actualKeys.some((key) => !expectedKeys.includes(key))
  ) {
    throw new Error("Provider request context contains unknown or missing fields.");
  }
  return {
    correlationId: correlationId(context.correlationId),
    feature: oneOf(context.feature, "feature", PROVIDER_REQUEST_FEATURES),
    projectId: trustedProjectId(context.projectId),
    source: oneOf(context.source, "source", PROVIDER_REQUEST_SOURCES),
    trigger: oneOf(context.trigger, "trigger", PROVIDER_REQUEST_TRIGGERS),
  };
}

function trustedProjectId(value: string) {
  // Validate tag compatibility without changing the database identity.
  sanitizedIdentifier(value, "projectId", MAX_PROJECT_ID_LENGTH);
  return value;
}

export function buildProviderTag(input: BuildProviderTagInput) {
  const context = normalizedContext(input.context);
  if (input.read !== undefined && input.read !== 2) {
    throw new Error("Provider request read is invalid.");
  }
  // Supplied sources are validated strictly; undefined is the legacy no-attribution path.
  const credentialSource =
    input.credentialSource === undefined
      ? null
      : oneOf(input.credentialSource, "credentialSource", PROVIDER_CREDENTIAL_SOURCES);
  const configuredSlug =
    typeof input.instanceSlug === "string" ? parseProviderInstanceSlug(input.instanceSlug) : null;
  let app = (configuredSlug ?? DEFAULT_INSTANCE_SLUG).slice(0, MAX_INSTANCE_SLUG_LENGTH);
  let projectId = sanitizedIdentifier(context.projectId, "projectId", MAX_PROJECT_ID_LENGTH);
  const credentialPart = credentialSource === null ? "" : `;cs=${credentialSource}`;
  const stage = input.stage === undefined ? deploymentProviderStage() : providerStage(input.stage);
  const readPart = input.read === 2 ? SECOND_READ_SUFFIX : "";
  const fixed = `app=;stage=${stage};src=${context.source}${credentialPart};trg=${context.trigger};f=${context.feature};p=;c=${context.correlationId}${readPart}`;
  let excess = byteLength(fixed) + byteLength(app) + byteLength(projectId) - MAX_TAG_LENGTH;
  if (excess > 0) {
    const projectReduction = Math.min(excess, projectId.length - MIN_NON_KEY_VALUE_LENGTH);
    projectId = projectId.slice(0, projectId.length - projectReduction);
    excess -= projectReduction;
  }
  if (excess > 0) {
    const appReduction = Math.min(excess, app.length - MIN_NON_KEY_VALUE_LENGTH);
    app = app.slice(0, app.length - appReduction);
    excess -= appReduction;
  }
  if (excess > 0) {
    throw new Error("Provider request correlationId is too long for the 255-byte provider tag.");
  }
  const tag = `app=${app};stage=${stage};src=${context.source}${credentialPart};trg=${context.trigger};f=${context.feature};p=${projectId};c=${context.correlationId}${readPart}`;
  if (byteLength(tag) > MAX_TAG_LENGTH) {
    throw new Error("Provider request tag exceeds 255 bytes.");
  }
  return tag;
}

/** 1 when the tag has no read suffix. Null when a read marker is present and is not `;r=2`. */
export function providerTagRead(tag: string): 1 | 2 | null {
  const at = tag.lastIndexOf(";r=");
  if (at === -1) return 1;
  if (tag.slice(at) !== SECOND_READ_SUFFIX || tag.slice(0, at).includes(";r=")) return null;
  return 2;
}

export function providerTagBase(tag: string) {
  return providerTagRead(tag) === 2 ? tag.slice(0, -SECOND_READ_SUFFIX.length) : tag;
}

function tagFields(tag: string) {
  if (providerTagRead(tag) === null) return null;
  const fields = new Map<string, string>();
  for (const part of providerTagBase(tag).split(";")) {
    const eq = part.indexOf("=");
    const key = eq <= 0 ? "" : part.slice(0, eq);
    if (!key || fields.has(key)) return null;
    fields.set(key, part.slice(eq + 1));
  }
  if ([...fields.values()].some((value) => value.length === 0)) return null;
  const keys = [...fields.keys()];
  const expected = fields.has("cs")
    ? ["app", "stage", "src", "cs", "trg", "f", "p", "c"]
    : ["app", "stage", "src", "trg", "f", "p", "c"];
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index]))
    return null;
  return fields;
}

/** First read returns the tag unchanged. A canonical second read is rebuilt inside 255 bytes. */
export function providerTagForRead(tag: string, read: 1 | 2) {
  if (read === 1) {
    if (providerTagRead(tag) !== 1) throw new Error("Provider request read is invalid.");
    return tag;
  }
  if (providerTagRead(tag) === 2) return tag;
  const fields = tagFields(tag);
  const cs = fields?.get("cs");
  const credentialSource: ProviderCredentialSource | undefined =
    cs === "own" || cs === "hosted" ? cs : undefined;
  if (fields && (cs === undefined || credentialSource)) {
    const base: BuildProviderTagInput = {
      context: {
        correlationId: fields.get("c") ?? "",
        feature: fields.get("f") as ProviderRequestContext["feature"],
        projectId: fields.get("p") ?? "",
        source: fields.get("src") as ProviderRequestContext["source"],
        trigger: fields.get("trg") as ProviderRequestContext["trigger"],
      },
      instanceSlug: fields.get("app"),
      stage: fields.get("stage"),
      ...(credentialSource ? { credentialSource } : {}),
    };
    try {
      if (buildProviderTag(base) === tag) return buildProviderTag({ ...base, read: 2 });
    } catch {
      // An opaque tag that only looks structured keeps a literal suffix when it fits.
    }
  }
  const suffixed = `${tag}${SECOND_READ_SUFFIX}`;
  if (providerTagRead(tag) !== 1 || byteLength(suffixed) > MAX_TAG_LENGTH) {
    throw new Error("Provider request tag exceeds 255 bytes.");
  }
  return suffixed;
}

export function resolveProviderInstanceSlug(settings: readonly { key: string; value: string }[]) {
  const values = new Map(settings.map((setting) => [setting.key, setting.value]));
  const canonical = values.get(PROVIDER_INSTANCE_SLUG_SETTING_KEY);
  const legacy = values.get(LEGACY_PROVIDER_INSTANCE_SLUG_SETTING_KEY);
  return (
    (canonical ? parseProviderInstanceSlug(canonical) : null) ??
    (legacy ? parseProviderInstanceSlug(legacy) : null) ??
    DEFAULT_INSTANCE_SLUG
  );
}

let cachedInstanceSlug: { expiresAt: number; value: string } | null = null;

async function providerInstanceSlug() {
  if (cachedInstanceSlug && cachedInstanceSlug.expiresAt > Date.now())
    return cachedInstanceSlug.value;
  let value = DEFAULT_INSTANCE_SLUG;
  try {
    const settings = await prisma.instanceSetting.findMany({
      select: { key: true, value: true },
      where: {
        key: {
          in: [PROVIDER_INSTANCE_SLUG_SETTING_KEY, LEGACY_PROVIDER_INSTANCE_SLUG_SETTING_KEY],
        },
      },
    });
    value = resolveProviderInstanceSlug(settings);
  } catch {
    // A neutral fallback retains attribution during a settings-store failure.
  }
  cachedInstanceSlug = { expiresAt: Date.now() + INSTANCE_SLUG_CACHE_MS, value };
  return value;
}

export async function createProviderRequestAttribution(
  context: ProviderRequestContext,
  credential?: ProviderCredential,
  credentialSource?: ProviderCredentialSource,
): Promise<ProviderRequestAttribution> {
  const normalized = normalizedContext(context);
  const instanceSlug = await providerInstanceSlug();
  const tag = buildProviderTag({
    context: normalized,
    credentialSource,
    instanceSlug,
    stage: deploymentProviderStage(),
  });
  if (credential === undefined) return { context: normalized, tag };
  return { context: normalized, credential, tag };
}
