import fs from "node:fs/promises";
import { expect, type Page } from "@playwright/test";

const otpFile = process.env.BISIBILITY_E2E_OTP_FILE;
const wizardNavigationTimeout = 30_000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function latestOtpFor(email: string) {
  if (!otpFile) {
    throw new Error("BISIBILITY_E2E_OTP_FILE is required.");
  }

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const raw = await fs.readFile(otpFile, "utf8");
      const otp = (JSON.parse(raw) as Record<string, string>)[email.toLowerCase()];
      if (otp) return otp;
    } catch {
      // The dev server writes the capture asynchronously.
    }
    await sleep(250);
  }

  throw new Error(`OTP for ${email} was not captured.`);
}

export async function signIn(page: Page, email: string, options: { navigate?: boolean } = {}) {
  if (options.navigate !== false) await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send login code" }).click();
  const firstBox = page.getByRole("textbox", { name: "Code", exact: true });
  await expect(firstBox).toBeVisible();
  await firstBox.focus();
  await page.keyboard.type(await latestOtpFor(email));
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page).toHaveURL(/\/(app\/[^/]+\/dashboard|onboarding)(\?|$)/);
}

async function clickWizardPrimary(page: Page, label: string, nextUrl: RegExp) {
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const button = page.getByRole("button", { name: label, exact: true });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page).toHaveURL(nextUrl, { timeout: wizardNavigationTimeout });
}

export async function testAndSaveDataForSeo(page: Page) {
  const status = page.locator("#onboarding-step-form").getByRole("status");
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
    await page.getByLabel("API login").fill("fake-login");
    await page.getByRole("textbox", { name: /API password/ }).fill("fake-secret");
    const testButton = page.getByRole("button", { name: "Test connection", exact: true });
    try {
      await expect(testButton).toBeEnabled({ timeout: 5000 });
      await testButton.click({ timeout: 5000 });
      await expect(status).toContainText("DataForSEO verified", { timeout: 10_000 });
      break;
    } catch (error) {
      if (attempt === 1) throw error;
      // The first Next 16 dev compilation can reload the route after the idempotent
      // connection test, dropping its client result. Refill and retry once after hydration.
      await page.waitForLoadState("networkidle");
    }
  }
  const saveButton = page.getByRole("button", { name: "Save connection", exact: true });
  await expect(saveButton).toBeEnabled();
  await saveButton.click();
  await expect(status).toContainText("DataForSEO connected", {
    timeout: 15000,
  });
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
}

/** Provider controls remount once provider access is verified, closing any drawer opened earlier. */
async function waitForProviderControls(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await expect(page.getByText("Verifying provider access...", { exact: true })).toHaveCount(0, {
    timeout: wizardNavigationTimeout,
  });
}

export async function connectFakeDataForSeo(page: Page, projectRef: string) {
  await page.goto(`/app/${projectRef}/providers`);
  const card = page
    .locator("div")
    .filter({ has: page.getByRole("heading", { name: "DataForSEO", exact: true, level: 3 }) })
    .filter({ has: page.getByRole("button", { name: "Connect", exact: true }) })
    .last();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await waitForProviderControls(page);
    await card.getByRole("button", { name: "Connect", exact: true }).click();
    const drawer = page.getByRole("dialog").filter({ has: page.getByLabel("API login") });
    try {
      await drawer.getByLabel("API login").fill("fake-login", { timeout: 10_000 });
      await drawer.getByRole("textbox", { name: /API password/ }).fill("fake-secret");
      await drawer.getByRole("button", { name: "Test connection", exact: true }).click();
      const connect = drawer.getByRole("button", { name: "Connect provider", exact: true });
      await expect(connect).toBeEnabled({ timeout: 15_000 });
      await connect.click();
      await expect(drawer).toHaveCount(0, { timeout: 15_000 });
      break;
    } catch (error) {
      if (attempt === 1) throw error;
      // A first dev compilation can still refresh the route under the open drawer. Reload and
      // repeat the idempotent test once; nothing is saved before Connect provider succeeds.
      await page.reload();
    }
  }
  await expect(card.getByText("Connected", { exact: true })).toBeVisible({ timeout: 15_000 });
}

/** Creates the project's first market through the Rank Tracker with one pasted keyword. */
export async function addFirstKeyword(page: Page, projectRef: string, keyword: string) {
  await page.goto(`/app/${projectRef}/rank-tracker?add=1`);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  await page.getByRole("button", { name: "New market", exact: true }).click();
  const market = page.getByRole("dialog", { name: "New market" });
  await market.getByRole("button", { name: "Country", exact: true }).click();
  await page.getByRole("menuitem", { name: "United States", exact: true }).click();
  await market.getByRole("button", { name: "Language", exact: true }).click();
  await page
    .getByRole("menuitem", { name: /^English/ })
    .first()
    .click();
  await market.getByRole("button", { name: "Devices", exact: true }).click();
  await page.getByRole("menuitem", { name: "Desktop", exact: true }).click();
  await market.getByText("Paste", { exact: true }).click();
  await market.getByRole("textbox", { name: "Paste keywords" }).fill(keyword);
  const create = market.getByRole("button", { name: "Create market", exact: true });
  await expect(create).toBeEnabled();
  await create.click();
  await expect(market).toHaveCount(0, { timeout: wizardNavigationTimeout });
}

export async function completeOnboarding(
  page: Page,
  suffix: string,
  options: { skipProvider?: boolean } = {},
) {
  const domain = `e2e-${suffix}.example.com`;
  const keyword = `rank tracker ${suffix}`;

  await page.goto("/onboarding");
  const website = page.getByLabel("Your website", { exact: true });
  await expect(website).toBeVisible();
  await website.fill(domain);
  await clickWizardPrimary(page, "Create project", /\/app\/prj_[^/]+\/getting-started$/);

  const projectRef = new URL(page.url()).pathname.split("/")[2];
  if (!projectRef) throw new Error("Quick create did not land on project-scoped getting started.");
  if (!options.skipProvider) await connectFakeDataForSeo(page, projectRef);
  await addFirstKeyword(page, projectRef, keyword);
  return { keyword, projectRef };
}
