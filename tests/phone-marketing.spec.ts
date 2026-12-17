import { expect, test } from "@playwright/test";
import { errorsOf, quiet } from "./helpers";

/**
 * The public pages on a phone (Pixel 7, touch): the home page's first screen
 * holds the headline and both buttons, every button and link on it is 44 px
 * to hit, and the plan comparison on /pricing stacks into one card per
 * feature instead of a table that scrolls sideways.
 */
test.beforeEach(async ({ context }) => quiet(context));

const sideways = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("the home page's first screen reaches both buttons and every button on it is 44px to tap @phone", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "needs the phone project");
  const errors = errorsOf(page);
  await page.goto("/");
  const hero = page.locator("section").filter({ has: page.locator("#hero-h") });
  const height = page.viewportSize()!.height;

  // The headline, the line about who it is for and both buttons are on the first screen.
  await expect(hero.locator(".home-hero-lede")).toContainText("football coaches");
  for (const name of ["Start drawing — it is free", "Browse the starter plays"]) {
    const box = (await hero.getByRole("link", { name }).boundingBox())!;
    expect(box.y + box.height, `${name} is below the first screen`).toBeLessThanOrEqual(height);
  }

  // Nothing that is a button or a link on a line of its own is shorter than 44 px (links inside a sentence are left out).
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("a, button, summary, select")) {
      if (el.classList.contains("skip-link")) continue;
      const style = getComputedStyle(el);
      if (style.display === "inline" || style.display === "none" || style.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 44) out.push(`${el.tagName.toLowerCase()}.${el.className} ${Math.round(r.width)}x${Math.round(r.height)} ${(el.textContent || "").trim().slice(0, 30)}`);
    }
    return out;
  });
  expect(small, "buttons and links under 44px on the home page").toEqual([]);
  expect(await sideways(page), "the home page scrolls sideways").toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("the plan comparison on /pricing stacks into cards with the plan named on every line @phone", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "needs the phone project");
  const errors = errorsOf(page);
  await page.goto("/pricing");
  const table = page.locator("table.compare");
  await expect(table.locator("tbody tr").first()).toBeVisible();

  // No sideways scroll, in the table's own box or on the page; the header row is kept for screen readers only.
  const wrap = await page.locator(".compare-wrap").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(wrap, "the comparison scrolls sideways").toBeLessThanOrEqual(0);
  expect(await sideways(page), "the pricing page scrolls sideways").toBeLessThanOrEqual(0);
  const head = (await table.locator("thead").boundingBox())!;
  expect(head.width).toBeLessThanOrEqual(1);

  // Each row's four plan lines are stacked under the feature, and each one says which plan it is.
  const heads = (await table.locator("thead th").allTextContents()).slice(1);
  expect(heads.length).toBe(4);
  const first = table.locator("tbody tr").first();
  const feature = (await first.locator("th").boundingBox())!;
  const lines = first.locator("td");
  await expect(lines).toHaveCount(4);
  let top = feature.y + feature.height;
  for (let i = 0; i < 4; i++) {
    await expect(lines.nth(i)).toHaveAttribute("data-label", heads[i]);
    const box = (await lines.nth(i).boundingBox())!;
    expect(box.y, "plan lines run down the card").toBeGreaterThanOrEqual(top - 1);
    top = box.y + box.height;
  }
  const label = await lines.first().evaluate((el) => getComputedStyle(el, "::before").content);
  expect(label).toBe(`"${heads[0]}"`);
  expect(errors).toEqual([]);
});
