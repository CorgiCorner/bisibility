import { prisma } from "@/lib/db/prisma";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { emailBudgetUtcDay, reserveEmailDailyBudget } from "./budget";

const testDays = [new Date("2039-03-14T10:00:00.000Z"), new Date("2039-03-15T10:00:00.000Z")].map(
  emailBudgetUtcDay,
);

afterEach(async () => {
  vi.unstubAllEnvs();
  await prisma.emailDailyStat.deleteMany({ where: { day: { in: testDays } } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("email daily budget postgres concurrency", () => {
  it("handles concurrent first-of-day reservations without unique constraint races", async () => {
    vi.stubEnv("EMAIL_DAILY_BUDGET_BULK", "2");
    const day = testDays[0];
    await prisma.emailDailyStat.deleteMany({ where: { day } });

    const results = await Promise.all(
      Array.from({ length: 10 }, () => reserveEmailDailyBudget("bulk", day)),
    );

    expect(results.filter((entry) => entry.granted)).toHaveLength(2);
    expect(results.filter((entry) => entry.notificationDue)).toHaveLength(1);
    const rows = await prisma.emailDailyStat.findMany({ where: { category: "bulk", day } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(2);
  });

  it("handles concurrent interactive transaction reservations safely", async () => {
    vi.stubEnv("EMAIL_DAILY_BUDGET_TRANSACTIONAL", "2");
    const day = testDays[1];
    await prisma.emailDailyStat.deleteMany({ where: { day } });

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        prisma.$transaction((tx) => reserveEmailDailyBudget("transactional", day, tx)),
      ),
    );

    expect(results.filter((entry) => entry.granted)).toHaveLength(2);
    expect(results.filter((entry) => entry.notificationDue)).toHaveLength(1);
    const rows = await prisma.emailDailyStat.findMany({
      where: { category: "transactional", day },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(2);
  });
});
