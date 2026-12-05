import { expect, test } from "@playwright/test";
import { errorsOf, quiet, seedReady } from "./helpers";

/**
 * Recent screens (Wes, 2026-12-05: keep the pages easy to go back and forth between, with
 * the previous ones kept open): every tool screen the coach has been on this visit is a tab
 * under the top bar, and a tab takes them back to the address it was left on, scrolled
 * where it was left, with the searches and filters still typed in. Taking one off the bar
 * forgets how it was left. A fresh visit starts clean; a reload keeps the memory.
 */
test.beforeEach(async ({ context }) => quiet(context));

const rail = (page: import("@playwright/test").Page) => page.locator("aside#rail-nav").getByRole("navigation", { name: "Playbook" });

test("the bar appears with a second screen and brings each one back as it was left", async ({ page }) => {
  const errors = errorsOf(page);
  await seedReady(page);
  const bar = page.getByRole("navigation", { name: "Recent screens" });
  // One screen is nothing to go back to.
  await expect(bar).toHaveCount(0);

  // Search the Vault, then go to the starter plays and scroll down them.
  await page.getByLabel("Search the Vault").fill("stick");
  await rail(page).getByRole("link", { name: /Starter plays/ }).click();
  await expect(page).toHaveURL(/\/starters/);
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("listitem")).toHaveText(["Vault×", "Starter plays"]);
  await expect(bar.locator("li.is-here")).toHaveText("Starter plays");
  await expect(page.getByLabel("Search starter plays")).toHaveValue("");
  await page.evaluate(() => window.scrollTo(0, 700));
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(300);
  const left = await page.evaluate(() => Math.round(window.scrollY));
  await page.waitForTimeout(250);

  // The Vault chip: the search is still typed in.
  await bar.getByRole("link", { name: "Back to Vault, where you left it" }).click();
  await expect(page).toHaveURL(/\/vault/);
  await expect(page.getByLabel("Search the Vault")).toHaveValue("stick");
  await expect(bar.locator("li.is-here")).toHaveText("Vault");

  // And the other way: the starters, scrolled where they were.
  await bar.getByRole("link", { name: "Back to Starter plays, where you left it" }).click();
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(left - 40);

  // A plain click on the side menu still opens a screen at the top.
  await page.evaluate(() => window.scrollTo(0, 400));
  await rail(page).getByRole("link", { name: /The Vault/ }).click();
  await expect(page).toHaveURL(/\/vault/);
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);

  // A reload keeps the memory (the bar and the typed search).
  await page.reload();
  await expect(bar.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByLabel("Search the Vault")).toHaveValue("stick");
  expect(errors).toEqual([]);
});

test("Forget takes a screen off the bar and what was typed on it", async ({ page }) => {
  await seedReady(page);
  const bar = page.getByRole("navigation", { name: "Recent screens" });
  await page.getByLabel("Search the Vault").fill("slant");
  await rail(page).getByRole("link", { name: /Starter plays/ }).click();
  await expect(bar.getByRole("listitem")).toHaveCount(2);
  await bar.getByRole("button", { name: "Forget Vault" }).click();
  // One screen left: the bar steps away.
  await expect(bar).toHaveCount(0);
  await rail(page).getByRole("link", { name: /The Vault/ }).click();
  await expect(page.getByLabel("Search the Vault")).toHaveValue("");
});

test("the Designer's Go to menu lists where you have been, each back as it was left", async ({ page }) => {
  await seedReady(page);
  await page.getByLabel("Search the Vault").fill("stick");
  await rail(page).getByRole("link", { name: /Starter plays/ }).click();
  await expect(page).toHaveURL(/\/starters/);
  await page.getByRole("button", { name: /^Edit .* in the designer$/ }).first().click();
  await page.locator(".stage-frame svg").first().waitFor();
  await page.getByRole("button", { name: /^Go to/ }).first().click();
  const back = page.getByRole("button", { name: "Back to Vault, where you left it" });
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/vault/);
  await expect(page.getByLabel("Search the Vault")).toHaveValue("stick");
});
