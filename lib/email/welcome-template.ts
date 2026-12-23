import { appPath, appRootPath } from "@/lib/routing/app-path";
import { absoluteUrl } from "@/lib/seo/origin";
import { escapeHtml } from "./escape-html";

export type WelcomeEmailSender = {
  founderName: string | null;
  from: string;
  replyTo: string;
};

type WelcomeIdentity = {
  email: string;
  name: string;
  profileNameTrusted: boolean;
};

type WelcomeVariant = "completed" | "incomplete";

type WelcomeEmailInput = WelcomeIdentity &
  WelcomeEmailSender & { origin: string; projectRef: string | null; variant: WelcomeVariant };
type WelcomeFollowupInput = WelcomeIdentity & WelcomeEmailSender & { unsubscribeUrl: string };
type WelcomePmfCheckinInput = WelcomeFollowupInput;

function comparableName(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export function welcomeGreetingName({ email, name, profileNameTrusted }: WelcomeIdentity) {
  const normalized = name.replace(/\s+/g, " ").trim();
  if (!normalized || normalized.toLocaleLowerCase("en-US") === email.toLocaleLowerCase("en-US")) {
    return "there";
  }

  const emailLocalPart = email.split("@", 1)[0] ?? "";
  const derivedFromEmail = comparableName(normalized) === comparableName(emailLocalPart);
  if (derivedFromEmail || (!profileNameTrusted && !normalized.includes(" "))) return "there";

  const firstName = normalized.split(" ", 1)[0]?.replace(/[^\p{L}\p{M}'-]/gu, "") ?? "";
  return firstName.slice(0, 50) || "there";
}

function paragraph(value: string) {
  return `<p>${value}</p>`;
}

function anchor(url: string, label: string) {
  return `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
}

function signatureLines(founderName: string | null): string[] {
  return founderName ? [founderName, "founder, bisibility"] : ["bisibility team"];
}

function signatureHtmlLines(founderName: string | null): string[] {
  return founderName ? [escapeHtml(founderName), "founder, bisibility"] : ["bisibility team"];
}

export function welcomeEmail(input: WelcomeEmailInput) {
  const greeting = welcomeGreetingName(input);
  const safeGreeting = escapeHtml(greeting);
  const founder = input.founderName;
  const appUrl = absoluteUrl(input.origin, appRootPath());
  const sigText = signatureLines(founder);
  const sigHtml = signatureHtmlLines(founder).map(paragraph).join("");

  const readEveryEmail = founder ? "I read every email." : "Every reply is read.";
  const tellWhere = founder
    ? "hit reply and tell me where"
    : "hit reply and let the team know where";

  let subject: string;
  let text: string;
  let html: string;

  if (input.variant === "completed") {
    // Without an onboarded project there is no project-scoped route to send them to,
    // so the link falls back to the workspace root rather than a guessed URL.
    const alertsUrl = input.projectRef
      ? absoluteUrl(input.origin, appPath(input.projectRef, "alerts"))
      : appUrl;
    const question =
      "Quick question - what made you sign up today, and what were you using before?";

    subject = "quick note on bisibility";
    text = [
      `Hey ${greeting},`,
      "",
      "Thanks for setting up bisibility.",
      "",
      `If you do one thing first, add your main domain and switch on ranking alerts so you hear about moves right away: ${alertsUrl}`,
      "",
      question,
      "",
      `Hit reply anytime if anything feels unclear or broken. ${readEveryEmail}`,
      "",
      ...sigText,
    ].join("\n");

    html = [
      paragraph(`Hey ${safeGreeting},`),
      paragraph("Thanks for setting up bisibility."),
      paragraph(
        `If you do one thing first, add your main domain and switch on ranking alerts so you hear about moves right away: ${anchor(alertsUrl, alertsUrl)}`,
      ),
      paragraph(question),
      paragraph(
        `Hit reply anytime if anything feels unclear or broken. ${escapeHtml(readEveryEmail)}`,
      ),
      sigHtml,
    ].join("");
  } else {
    const resumeUrl = input.projectRef
      ? absoluteUrl(input.origin, appPath(input.projectRef, "getting-started"))
      : absoluteUrl(input.origin, "/onboarding");
    subject = "need a hand finishing bisibility setup?";
    text = [
      `Hey ${greeting},`,
      "",
      `Thanks for signing up. Looks like setup did not get all the way through - all good, nothing is lost. Pick it up here: ${resumeUrl}`,
      "",
      "If the provider step held you up, you can connect your own provider account and pay them directly.",
      "",
      "Prefer to skip that step? Use credits on bisibility Cloud instead: top up in the app and use supported features without connecting your own provider account.",
      "",
      `If it broke or was confusing, ${tellWhere}. ${readEveryEmail}`,
      "",
      ...sigText,
    ].join("\n");

    html = [
      paragraph(`Hey ${safeGreeting},`),
      paragraph(
        `Thanks for signing up. Looks like setup did not get all the way through - all good, nothing is lost. Pick it up here: ${anchor(resumeUrl, resumeUrl)}`,
      ),
      paragraph(
        "If the provider step held you up, you can connect your own provider account and pay them directly.",
      ),
      paragraph(
        "Prefer to skip that step? Use credits on bisibility Cloud instead: top up in the app and use supported features without connecting your own provider account.",
      ),
      paragraph(
        `If it broke or was confusing, ${escapeHtml(tellWhere)}. ${escapeHtml(readEveryEmail)}`,
      ),
      sigHtml,
    ].join("");
  }

  return {
    from: input.from,
    html,
    replyTo: input.replyTo,
    subject,
    text,
  };
}

export function welcomeFollowupEmail(input: WelcomeFollowupInput) {
  const greeting = welcomeGreetingName(input);
  const safeGreeting = escapeHtml(greeting);
  const founder = input.founderName;

  const openingText = founder
    ? `${founder} here, I build bisibility.`
    : "A quick check-in from bisibility.";
  const openingHtml = founder
    ? `${escapeHtml(founder)} here, I build bisibility.`
    : "A quick check-in from bisibility.";
  const walkthroughText = founder
    ? "If you have not had a chance to finish setup (provider connection is the usual culprit), I am happy to jump on a quick 10-15 min walkthrough call or help over email."
    : "If setup is not finished yet (provider connection is the usual culprit), reply to schedule a quick 10-15 min walkthrough call or get help over email.";
  const replyText = founder
    ? "Or hit reply with a 1-line note on what you are trying to get done, and I will point you straight to it. I read and answer every reply."
    : "Or reply with a 1-line note on what you are trying to get done for a direct pointer. Every reply is read and answered.";
  const sigText = founder ? founder : "bisibility team";
  const sigHtml = founder ? escapeHtml(founder) : "bisibility team";

  const html = [
    paragraph(`Hey ${safeGreeting},`),
    paragraph(openingHtml),
    paragraph(escapeHtml(walkthroughText)),
    paragraph(escapeHtml(replyText)),
    paragraph(sigHtml),
    paragraph(
      `Do not want these founder check-ins? ${anchor(input.unsubscribeUrl, "Unsubscribe")}.`,
    ),
  ].join("");

  const text = [
    `Hey ${greeting},`,
    "",
    openingText,
    "",
    walkthroughText,
    "",
    replyText,
    "",
    sigText,
    "",
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join("\n");

  return {
    from: input.from,
    html,
    replyTo: input.replyTo,
    subject: "can I help you set up bisibility?",
    text,
  };
}

export function welcomePmfCheckinEmail(input: WelcomePmfCheckinInput) {
  const greeting = welcomeGreetingName(input);
  const safeGreeting = escapeHtml(greeting);
  const founder = input.founderName;

  const opening = founder
    ? `${founder} here - you signed up for bisibility about a week ago, and your honest feedback shapes what gets built next.`
    : "A quick check-in from bisibility - you signed up about a week ago, and honest feedback shapes what gets built next.";
  const improvements = founder
    ? "Right now I am focused on two improvements: faster rank-check alerts and cleaner provider setup and reporting."
    : "Right now the focus is on two improvements: faster rank-check alerts and cleaner provider setup and reporting.";
  const question = "How would you feel if you could no longer use bisibility?";
  const options = [
    "A) Very disappointed",
    "B) Somewhat disappointed",
    "C) Not disappointed (or I have not really used it yet)",
  ] as const;
  const replyPrompt = founder
    ? "Just hit reply with A, B, or C (and one line on why if you have 10 seconds). I read every reply."
    : "Just reply with A, B, or C (and one line on why if there is 10 seconds to spare). Every reply is read.";
  const sigText = founder ? [founder, "founder, bisibility"] : ["bisibility team"];
  const sigHtml = signatureHtmlLines(founder).map(paragraph).join("");

  const html = [
    paragraph(`Hey ${safeGreeting},`),
    paragraph(escapeHtml(opening)),
    paragraph(escapeHtml(improvements)),
    paragraph(question),
    ...options.map((option) => paragraph(escapeHtml(option))),
    paragraph(escapeHtml(replyPrompt)),
    sigHtml,
    paragraph(
      `Do not want these founder check-ins? ${anchor(input.unsubscribeUrl, "Unsubscribe")}.`,
    ),
  ].join("");

  const text = [
    `Hey ${greeting},`,
    "",
    opening,
    "",
    improvements,
    "",
    question,
    "",
    ...options,
    "",
    replyPrompt,
    "",
    ...sigText,
    "",
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join("\n");

  return {
    from: input.from,
    html,
    replyTo: input.replyTo,
    subject: "Feedback",
    text,
  };
}
