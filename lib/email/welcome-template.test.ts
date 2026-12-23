import { describe, expect, it } from "vitest";
import {
  welcomeEmail,
  welcomeFollowupEmail,
  welcomeGreetingName,
  welcomePmfCheckinEmail,
} from "./welcome-template";

const origin = "https://cloud.example.com";
const appUrl = `${origin}/app`;
const projectRef = "prj_a00000000000000000000000";
const unsubscribeUrl = `${origin}/email/unsubscribe?token=signed`;
const sender = {
  founderName: "Ada" as string | null,
  from: "Ada from bisibility <hello@example.com>",
  replyTo: "replies@example.com",
};
const nullBase = {
  email: "owner@example.com",
  founderName: null,
  from: "bisibility <hello@example.com>",
  origin,
  profileNameTrusted: false,
  projectRef: null,
  replyTo: "hello@example.com",
};

const FIRST_PERSON_RE = /\b(?:i|me|my|mine|we|us|our|ours)\b/gi;
const firstPersonPronouns = (text: string): string[] => text.match(FIRST_PERSON_RE) ?? [];

const FORBIDDEN_HTML = [
  "<!doctype",
  "<html",
  "<body",
  "background:",
  "<table",
  "border:",
  "border-radius:",
  "<button",
  "display:none",
  "max-height:0",
  "/bisibility-icon-400.png",
] as const;

function assertMinimalHtml(html: string) {
  for (const marker of FORBIDDEN_HTML) expect(html).not.toContain(marker);
  expect(html).not.toMatch(/<style/i);
  expect(html).not.toContain("<br");
  expect(html).not.toContain("<br/>");
  expect(html).not.toContain("<br />");
  const tags = [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)].map((m) => m[1].toLowerCase());
  for (const tag of tags) {
    expect(["p", "a"]).toContain(tag);
  }
  for (const opening of html.matchAll(/<a\s+href="([^"]*)"\s*>/g)) {
    expect(opening[0]).toMatch(/^<a href="[^"]*">$/);
  }
  expect(html.match(/<p>/g)?.length ?? 0).toBe(html.match(/<\/p>/g)?.length ?? 0);
  expect(html.match(/<a\s+href="[^"]*">/g)?.length ?? 0).toBe(html.match(/<\/a>/g)?.length ?? 0);
}

function assertNoSelfHosting(text: string, html: string) {
  for (const body of [text, html]) {
    expect(body).not.toContain("self-host");
    expect(body).not.toContain("/docs");
    expect(body).not.toContain("P.S.");
  }
}

function assertNoSelfHostOrPS(text: string, html: string) {
  for (const body of [text, html]) {
    expect(body).not.toContain("self-host");
    expect(body).not.toContain("P.S.");
  }
}

function assertNoEmDash(text: string, html: string) {
  expect(text).not.toContain("\u2014");
  expect(html).not.toContain("\u2014");
}

function assertNoStep(text: string, html: string) {
  expect(text).not.toContain("?step=");
  expect(html).not.toContain("?step=");
}

describe("greeting name", () => {
  const g = (name: string, email = "michal@example.com", trusted = false) =>
    welcomeGreetingName({ email, name, profileNameTrusted: trusted });

  it("uses trusted profile names or real multi-word names", () => {
    expect(g("michal")).toBe("there");
    expect(g("Ada Lovelace")).toBe("Ada");
    expect(g("Ada", "ada@example.com", true)).toBe("there");
    expect(g("Ada", "ada.lovelace@example.com", true)).toBe("Ada");
  });
});

describe("welcome email variant A (onboarding completed)", () => {
  const alertsUrl = `${origin}/app/${projectRef}/alerts`;

  const completedInput = {
    email: "owner@example.com",
    name: "Owner Example",
    origin,
    profileNameTrusted: false,
    projectRef: projectRef as string | null,
    variant: "completed" as const,
    ...sender,
  };
  const message = welcomeEmail(completedInput);

  const expectedText = [
    "Hey Owner,",
    "",
    "Thanks for setting up bisibility.",
    "",
    `If you do one thing first, add your main domain and switch on ranking alerts so you hear about moves right away: ${alertsUrl}`,
    "",
    "Quick question - what made you sign up today, and what were you using before?",
    "",
    "Hit reply anytime if anything feels unclear or broken. I read every email.",
    "",
    "Ada",
    "founder, bisibility",
  ].join("\n");

  it("has the plain founder subject, text body, replyTo, and founder signature", () => {
    expect(message.subject).toBe("quick note on bisibility");
    expect(message.replyTo).toBe("replies@example.com");
    expect(message.text).toBe(expectedText);
    expect(message.text).toContain("Ada\nfounder, bisibility");
  });

  it("focuses on one clear first action with bare URL anchor", () => {
    const hrefs = [...message.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual([alertsUrl]);
    expect(message.html).toContain(`>${alertsUrl}</a>`);
  });

  it("falls back to the app root when there is no project", () => {
    const rootLinked = welcomeEmail({ ...completedInput, projectRef: null });

    const hrefs = [...rootLinked.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual([appUrl]);
    expect(rootLinked.text).toContain(`right away: ${appUrl}`);
  });

  it("uses minimal plain-style HTML with no heavy chrome, P.S., step query, or em dash", () => {
    assertNoSelfHostOrPS(message.text, message.html);
    assertNoStep(message.text, message.html);
    assertMinimalHtml(message.html);
    assertNoEmDash(message.text, message.html);
  });
});

describe("welcome email variant B (onboarding incomplete)", () => {
  const gettingStartedUrl = `${origin}/app/${projectRef}/getting-started`;
  const onboardingUrl = `${origin}/onboarding`;
  const message = welcomeEmail({
    email: "owner@example.com",
    name: "owner",
    origin,
    profileNameTrusted: false,
    projectRef,
    variant: "incomplete",
    ...sender,
  });

  const expectedText = [
    "Hey there,",
    "",
    `Thanks for signing up. Looks like setup did not get all the way through - all good, nothing is lost. Pick it up here: ${gettingStartedUrl}`,
    "",
    "If the provider step held you up, you can connect your own provider account and pay them directly.",
    "",
    "Prefer to skip that step? Use credits on bisibility Cloud instead: top up in the app and use supported features without connecting your own provider account.",
    "",
    "If it broke or was confusing, hit reply and tell me where. I read every email.",
    "",
    "Ada",
    "founder, bisibility",
  ].join("\n");

  it("has the plain founder subject and text body", () => {
    expect(message.subject).toBe("need a hand finishing bisibility setup?");
    expect(message.replyTo).toBe("replies@example.com");
    expect(message.text).toBe(expectedText);
  });

  it("presents BYOK and Cloud Credits consistently in text and HTML", () => {
    for (const body of [message.text, message.html]) {
      expect(body).toContain("connect your own provider account and pay them directly");
      expect(body).toContain("Use credits on bisibility Cloud instead");
      expect(body).toContain("top up in the app");
      expect(body).toContain("supported features without connecting your own provider account");
      expect(body).not.toContain("nothing goes through");
      expect(body).not.toContain("a few dollars a month");
    }
  });

  it("links to the project getting-started page when projectRef is present and no step query", () => {
    expect(message.text).toContain(gettingStartedUrl);
    expect(message.html).toContain(gettingStartedUrl);
    expect(message.html).toContain(`>${gettingStartedUrl}</a>`);
    assertNoStep(message.text, message.html);
    const hrefs = [...message.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual([gettingStartedUrl]);
  });

  it("falls back to /onboarding when no projectRef exists", () => {
    const noProject = welcomeEmail({
      email: "owner@example.com",
      name: "owner",
      origin,
      profileNameTrusted: false,
      projectRef: null,
      variant: "incomplete",
      ...sender,
    });
    expect(noProject.text).toContain(onboardingUrl);
    const hrefs = [...noProject.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual([onboardingUrl]);
  });

  it("uses minimal plain-style HTML with no self-hosting or em dash", () => {
    assertNoSelfHosting(message.text, message.html);
    assertMinimalHtml(message.html);
    assertNoEmDash(message.text, message.html);
  });
});

describe("welcome email founder-null fallback", () => {
  const completed = welcomeEmail({ ...nullBase, name: "Owner Example", variant: "completed" });
  const incomplete = welcomeEmail({ ...nullBase, name: "Owner Example", variant: "incomplete" });
  const followup = welcomeFollowupEmail({ ...nullBase, name: "owner", unsubscribeUrl });
  const pmfCheckin = welcomePmfCheckinEmail({ ...nullBase, name: "owner", unsubscribeUrl });

  it("variant A uses a neutral form for 'I read every email.'", () => {
    expect(completed.text).toContain("Every reply is read.");
    expect(completed.text).not.toContain("I read every email");
  });

  it("variant B keeps neutral reply wording when no founder is configured", () => {
    expect(incomplete.text).toContain(
      "hit reply and let the team know where. Every reply is read.",
    );
    expect(incomplete.text).not.toContain("tell me where");
    expect(incomplete.text).toContain("Use credits on bisibility Cloud instead");
  });

  it("uses the generic bisibility team signature and has no null leaks", () => {
    for (const message of [completed, incomplete, followup, pmfCheckin]) {
      expect(message.text).toContain("bisibility team");
      expect(message.text).not.toContain("founder, bisibility");
      expect(message.text).not.toContain("null");
    }
  });

  it("has no first-person pronouns in text or HTML across Mail #1 and Mail #2", () => {
    for (const message of [completed, incomplete, followup]) {
      expect(firstPersonPronouns(message.text)).toEqual([]);
      expect(firstPersonPronouns(message.html)).toEqual([]);
    }
  });

  it("keeps Mail #3 sender voice free of first-person pronouns when founder is null", () => {
    const withoutOptionC = (body: string) =>
      body.replace("C) Not disappointed (or I have not really used it yet)", "");
    expect(firstPersonPronouns(withoutOptionC(pmfCheckin.text))).toEqual([]);
    expect(firstPersonPronouns(withoutOptionC(pmfCheckin.html))).toEqual([]);
  });

  it("renders minimal HTML for Mail #1, Mail #2, and Mail #3", () => {
    assertMinimalHtml(completed.html);
    assertMinimalHtml(incomplete.html);
    assertMinimalHtml(followup.html);
    assertMinimalHtml(pmfCheckin.html);
  });
});

describe("follow-up email (Mail #2)", () => {
  it("founder voice retains approved copy, 10-15 min call offer, and unsubscribe URL with minimal HTML", () => {
    const message = welcomeFollowupEmail({
      email: "owner@example.com",
      name: "Owner Example",
      profileNameTrusted: false,
      unsubscribeUrl,
      ...sender,
    });

    expect(message.subject).toBe("can I help you set up bisibility?");
    expect(message.replyTo).toBe("replies@example.com");
    expect(message.text).toContain("Ada here, I build bisibility.");
    expect(message.text).toContain("10-15 min walkthrough call");
    expect(message.text).toContain("1-line note on what you are trying to get done");
    expect(message.text).toContain("I read and answer every reply.");
    expect(message.text).toContain(`Unsubscribe: ${unsubscribeUrl}`);
    expect(message.text).toContain("Ada");
    expect(message.html).toContain(`href="${unsubscribeUrl}"`);
    expect(message.html).toContain(">Unsubscribe</a>");
    assertMinimalHtml(message.html);
    assertNoEmDash(message.text, message.html);
  });

  it("uses generic voice when founder is null", () => {
    const message = welcomeFollowupEmail({
      ...nullBase,
      name: "owner",
      unsubscribeUrl,
    });

    expect(message.text).toContain("A quick check-in from bisibility.");
    expect(message.text).toContain("Every reply is read and answered.");
    expect(message.text).toContain("bisibility team");
    expect(message.text).not.toContain("I build bisibility.");
    expect(message.text).not.toContain("I read and answer");
    assertMinimalHtml(message.html);
    assertNoEmDash(message.text, message.html);
  });
});

describe("PMF check-in email (Mail #3)", () => {
  it("renders Sean Ellis PMF question, two improvement areas, reply invite, and unsubscribe link", () => {
    const message = welcomePmfCheckinEmail({
      email: "owner@example.com",
      name: "Owner Example",
      profileNameTrusted: false,
      unsubscribeUrl,
      ...sender,
    });

    expect(message.subject).toBe("Feedback");
    expect(message.replyTo).toBe("replies@example.com");
    for (const body of [message.text, message.html]) {
      expect(body).toContain("How would you feel if you could no longer use bisibility?");
      expect(body).toContain("A) Very disappointed");
      expect(body).toContain("B) Somewhat disappointed");
      expect(body).toContain("C) Not disappointed (or I have not really used it yet)");
      expect(body).toContain("faster rank-check alerts");
      expect(body).toContain("cleaner provider setup and reporting");
      expect(body).toContain("reply with A, B, or C");
    }
    expect(message.text).toContain(`Unsubscribe: ${unsubscribeUrl}`);
    expect(message.text).toContain("Ada\nfounder, bisibility");
    expect(message.html).toContain(`href="${unsubscribeUrl}"`);
    expect(message.html).toContain(">Unsubscribe</a>");
    assertMinimalHtml(message.html);
    assertNoEmDash(message.text, message.html);
    assertNoSelfHosting(message.text, message.html);
  });
});
