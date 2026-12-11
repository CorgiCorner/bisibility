export function recordKeywordsSavedMilestone(_input: {
  projectId: string;
  userId?: string | null;
  surface: string;
  at?: Date;
}): void {}

export function recordMcpConnectedMilestone(_input: {
  userId: string;
  authKind: "oauth" | "personal_token" | "project_key";
  at?: Date;
}): void {}

export function recordDomainVerifiedMilestone(_input: {
  userId: string;
  method: "dns_txt" | "search_console";
  at?: Date;
}): void {}
