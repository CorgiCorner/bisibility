import { describe, expect, it } from "vitest";
import { localizedAiSearchDeliveryCopy } from "./ai-search-delivery-copy";
import type { TriggeredAlertDeliveryPayload } from "./delivery";
import { renderAlertDigest } from "./digest-render";

const publicId = (prefix: string) => `${prefix}_a${"0".repeat(23)}`;

const keywordAlert: TriggeredAlertDeliveryPayload = {
  action: "Review the ranking change.",
  afterPosition: 4,
  alertId: publicId("al"),
  beforePosition: 2,
  conditionType: "position_drop",
  firedAt: "2026-07-21T10:00:00.000Z",
  headline: "Ranking changed",
  keyword: "keyword",
  keywordId: publicId("kw"),
  projectDomain: "example.com",
  projectId: publicId("prj"),
  ruleId: publicId("alr"),
  ruleName: "Ranking drops",
};

async function renderKeywordDigest(locale?: string) {
  return renderAlertDigest(
    {
      alerts: [keywordAlert],
      conditionType: "position_drop",
      createdAt: new Date("2026-07-21T10:00:00.000Z"),
      projectDomain: "example.com",
      projectId: publicId("prj"),
      projectName: "Example",
      ruleId: publicId("alr"),
      ruleName: "Ranking drops",
      suppressedTodayCount: 0,
    },
    await localizedAiSearchDeliveryCopy(locale),
  ).email;
}

describe("renderAlertDigest header labels", () => {
  it("keeps the English labels for the default locale", async () => {
    const email = await renderKeywordDigest();

    expect(email.text).toContain("Rule: Ranking drops");
    expect(email.text).toContain("Condition: position_drop");
    expect(email.text).toContain("Project: example.com");
    expect(email.html).toContain("<strong>Rule:</strong>");
    expect(email.html).toContain("<strong>Project:</strong>");
  });

  it("localizes the labels in both email variants for the recipient locale", async () => {
    const email = await renderKeywordDigest("pl");

    expect(email.text).toContain("Reguła: Ranking drops");
    expect(email.text).toContain("Warunek: position_drop");
    expect(email.text).toContain("Projekt: example.com");
    expect(email.text).not.toMatch(/^(Rule|Project|Condition):/m);
    expect(email.html).toContain("<strong>Reguła:</strong>");
    expect(email.html).toContain("<strong>Warunek:</strong>");
    expect(email.html).toContain("<strong>Projekt:</strong>");
  });
});
