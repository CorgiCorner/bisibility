"use server";
import { getActionActor, requireProjectScope } from "@/lib/actions/_shared";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { validateReturnTo } from "@/lib/auth/return-to";
import {
  prepareProjectDomainConnect,
  readProjectDnsProvider,
  readProjectDomainConnect,
} from "@/lib/domain-verification/domain-connect-service";
import { verificationInputSchema } from "@/lib/domain-verification/model";
import {
  checkDomainVerification,
  issueDomainVerification,
  readDomainVerification,
  verificationResource,
} from "@/lib/domain-verification/service";
import { isGoogleOAuthConfigured } from "@/lib/providers/analytics/google-client";
import { gscInstallUrl } from "@/lib/providers/analytics/gsc-install-url";
import { appPath } from "@/lib/routing/app-path";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const issueInput = verificationInputSchema.extend({ projectId: z.string().min(1) });
const checkInput = z.object({ projectId: z.string().min(1) }).strict();
const readInput = z
  .object({ projectId: z.string().min(1), returnPath: z.string().max(512).optional() })
  .strict();
const domainConnectStartInput = z
  .object({ projectId: z.string().min(1), returnPath: z.string().max(512).optional() })
  .strict();
async function scope(projectId: string) {
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "manage", projectId, { type: "project" });
  return { actor, project };
}
export async function startProjectDomainVerification(input: unknown) {
  const { projectId, method } = issueInput.parse(input);
  const { actor, project } = await scope(projectId);
  const result = await issueDomainVerification(project.id, actor, { method });
  recordAppAction(actor);
  revalidatePath("/app", "layout");
  revalidatePath("/onboarding");
  return verificationResource(result);
}
export async function checkProjectDomainVerification(input: unknown) {
  const { projectId } = checkInput.parse(input);
  const { actor, project } = await scope(projectId);
  const result = await checkDomainVerification(project.id, actor);
  recordAppAction(actor);
  revalidatePath("/app", "layout");
  revalidatePath("/onboarding");
  return verificationResource(result);
}
export async function detectProjectDnsProvider(input: unknown) {
  const { projectId } = checkInput.parse(input);
  const { actor, project } = await scope(projectId);
  return readProjectDnsProvider(project.id, actor);
}
export async function detectProjectDomainConnect(input: unknown) {
  const { projectId } = checkInput.parse(input);
  const { actor, project } = await scope(projectId);
  return readProjectDomainConnect(project.id, actor);
}
export async function readProjectDomainVerification(input: unknown) {
  const { projectId, returnPath } = readInput.parse(input);
  const { actor, project } = await scope(projectId);
  const verification = verificationResource(await readDomainVerification(project.id, actor));
  const candidate = validateReturnTo(returnPath);
  const safeReturnPath = candidate?.startsWith("/app") ? candidate : null;
  const gscInstallHref = isGoogleOAuthConfigured()
    ? gscInstallUrl(project.publicId, safeReturnPath ?? appPath(project.publicId, "search-console"))
    : null;
  return {
    canEdit: true,
    gscInstallHref,
    providersHref: appPath(project.publicId, "providers"),
    verification,
  };
}
export async function startProjectDomainConnect(input: unknown) {
  const { projectId, returnPath } = domainConnectStartInput.parse(input);
  const { actor, project } = await scope(projectId);
  const result = await prepareProjectDomainConnect(project.id, actor, { returnPath });
  recordAppAction(actor);
  revalidatePath("/app", "layout");
  revalidatePath("/onboarding");
  return result;
}
