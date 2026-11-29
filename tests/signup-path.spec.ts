import { expect, test } from "@playwright/test";
import { quiet, seedReady } from "./helpers";

test.beforeEach(async ({ context }) => quiet(context));

test("the home page says what a new account gets and its trial buttons open Create account", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator("section").filter({ has: page.locator("#hero-h") });
  await expect(hero.locator(".home-eyebrow")).toHaveText("Free to start · 14-day Head Coach trial · no card");
  // The first button still lets a coach draw with no account; the trial link is the second way in.
  await expect(hero.locator('a[href="/build"]').first()).toBeVisible();
  const heroTrial = hero.getByRole("link", { name: "Start your 14-day trial" });
  await expect(heroTrial).toHaveAttribute("href", "/signin?tab=up");

  const closing = page.locator("section").filter({ has: page.locator("#cta-h") });
  await expect(closing).toContainText("14 days of Head Coach with every tool on, no card");
  await expect(closing.getByRole("link", { name: "Start your 14-day trial" })).toHaveAttribute("href", "/signin?tab=up");

  await heroTrial.click();
  await expect(page).toHaveURL(/\/signin\?tab=up$/);
  const tabs = page.locator(".tab-row");
  await expect(tabs.getByRole("button", { name: "Create account" })).toHaveAttribute("aria-pressed", "true");
  await expect(tabs.getByRole("button", { name: "Sign in" })).toHaveAttribute("aria-pressed", "false");
});

test("the sign-in page names the trial on Create account and opens on Sign in with no tab asked for", async ({ page }) => {
  await page.goto("/signin?tab=up");
  await expect(page.getByText("Your 14-day Head Coach trial starts when you finish. Every tool on, no card.")).toBeVisible();
  await expect(page.locator(".auth-points")).toContainText("14 days of Head Coach to start, then free Sideline. No card");

  await page.goto("/signin");
  const tabs = page.locator(".tab-row");
  await expect(tabs.getByRole("button", { name: "Sign in" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Welcome back, Coach" })).toBeVisible();
});

/** Selects the first player with N and moves him a step, one change on the field. */
async function nudgePlayer(page: import("@playwright/test").Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(page.locator(".dz-status [role=status]")).toContainText("Selected", { timeout: 1000 });
  }).toPass();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".dz-status [role=status]")).toContainText("Moved");
}

async function openThirdPlay(page: import("@playwright/test").Page) {
  await page.goto("/vault");
  await page.locator('.play-card button[aria-label^="Open"]').nth(2).click();
  await expect(page).toHaveURL(/\/build\//);
  await page.locator(".stage-frame svg").first().waitFor();
  await page.waitForTimeout(300);
}

test("a signed-out coach is asked for an account on the first save and the third, never as a wall", async ({ page }) => {
  await page.route("**/api/billing/founding", (route) => route.fulfill({ json: { total: 50, left: 47 } }));
  await seedReady(page);
  await openThirdPlay(page);
  const card = page.getByTestId("signup-nudge");
  const askFlag = () => page.evaluate(() => localStorage.getItem("grid1ronvault.signupnudge.v1"));

  await nudgePlayer(page);
  expect(await askFlag()).toBeNull();
  await page.locator('[data-tour="dz-save"]').click();
  await expect(page.locator(".toast").filter({ hasText: "Saved in this browser." })).toBeVisible();
  await expect(card).toBeVisible();
  await expect(card).toContainText("Saved in this browser only.");
  await expect(card).toContainText("Make a free account to keep your plays on every device you coach from, and get 14 days of Head Coach with every tool on. No card.");
  // The founding rate comes from the server's count and OFFERS, as on Pricing.
  await expect(page.getByTestId("signup-nudge-rate")).toHaveText("Founding rate: the first 50 coaches on Head Coach pay $9 a month for life. 47 of 50 spots left.");
  expect(JSON.parse((await askFlag()) ?? "{}")).toEqual({ saves: 1, shown: 1 });

  // The card's button goes to the Create account tab.
  await card.getByRole("button", { name: "Create free account" }).click();
  await expect(page).toHaveURL(/\/signin\?tab=up$/);

  // A new visit: the second save gets the plain note and no card.
  await openThirdPlay(page);
  await nudgePlayer(page);
  await page.locator('[data-tour="dz-save"]').click();
  await expect(page.locator(".toast").filter({ hasText: "Sign in to keep it across devices." })).toBeVisible();
  await expect(card).toHaveCount(0);

  // The third save asks again, and Not now puts it away with the coach still on the field.
  await openThirdPlay(page);
  await nudgePlayer(page);
  await page.locator('[data-tour="dz-save"]').click();
  await expect(card).toContainText("plays saved in this browser only.");
  await card.getByRole("button", { name: "Not now" }).click();
  await expect(card).toHaveCount(0);
  await expect(page).toHaveURL(/\/build\//);
  expect(JSON.parse((await askFlag()) ?? "{}")).toEqual({ saves: 3, shown: 2 });
});

test("a signed-out coach who draws and never saves is asked once, and leaving asks to save first", async ({ page }) => {
  // The count didn't load: no founding line, the rest of the card still shows.
  await page.route("**/api/billing/founding", (route) => route.fulfill({ status: 503, json: { error: "down" } }));
  await seedReady(page);
  await openThirdPlay(page);
  const card = page.getByTestId("signup-nudge");
  // Each move of a newly selected player is its own undo step (a run of arrows on one player is one).
  await nudgePlayer(page);
  for (let i = 1; i < 24; i++) {
    await page.keyboard.press("n");
    await page.keyboard.press("ArrowRight");
  }
  await expect(page.locator(".dz-status [role=status]")).toContainText("Moved");
  await expect(card).toHaveCount(0);
  await page.keyboard.press("n");
  await page.keyboard.press("ArrowRight");
  await expect(card).toContainText("Want to keep what you're drawing?");
  await expect(page.getByTestId("signup-nudge-rate")).toHaveCount(0);

  // The play has unsaved changes, so Create free account asks to save it before going.
  await card.getByRole("button", { name: "Create free account" }).click();
  await expect(page.getByRole("dialog", { name: "Save this play before you go?" })).toBeVisible();
});
