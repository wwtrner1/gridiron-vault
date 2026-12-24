import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { errorsOf, quiet } from "./helpers";

/**
 * Who uses and stands behind GridIronVault, on the home page and /about (a site audit's "trust signals and social proof"
 * finding, 2026-12-17). The rule under test: every piece shows only when it has something true to say. With the real
 * numbers still small, nothing about usage shows; the founder note and /about say only what the site already stands on.
 * `/api/stats` is mocked in each test, so the numbers are the test's own.
 */
test.beforeEach(async ({ context }) => quiet(context));

const SECTIONS = ".home-proof, .home-voices";

test("with small numbers the home page shows no usage line, no quotes and no mentions, only who is behind it", async ({ page }) => {
  const errors = errorsOf(page);
  await page.route("**/api/stats", (route) => route.fulfill({ json: { coaches: 2, plays: 31 } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Nothing yet to show: no heading, empty box or placeholder is left behind.
  await expect(page.locator(SECTIONS)).toHaveCount(0);
  await expect(page.getByText("coaches saved plays here this week")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "What coaches say" })).toHaveCount(0);

  // The founder note says only facts the site already stands on, and no picture stands in for a missing one.
  const note = page.locator("section.home-founder");
  await note.scrollIntoViewIfNeeded();
  await expect(note.getByRole("heading", { name: "Built by a coach" })).toBeVisible();
  await expect(note).toContainText("Vaultline Sports LLC in Tennessee");
  await expect(note).toContainText("It opened on October 30, 2026");
  await expect(note.locator("img")).toHaveCount(0);
  await expect(note.getByRole("link", { name: "support@gridiron-vault.com" })).toHaveAttribute("href", "mailto:support@gridiron-vault.com");

  // The company is named, never the person who runs it (the owner's rule, 2026-12-24).
  await expect(note).not.toContainText(/\bWes\b/);

  // More about who makes it goes to /about.
  await note.getByRole("link", { name: /More about who makes it/ }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Built by a coach");
  expect(errors).toEqual([]);
});

test("a failed or malformed count answer leaves the home page exactly as it was", async ({ page }) => {
  for (const answer of [{ status: 503, json: { error: "down" } }, { status: 200, json: { coaches: "many", plays: null } }, { status: 200, body: "<html>not json</html>", contentType: "text/html" }]) {
    await page.route("**/api/stats", (route) => route.fulfill(answer));
    await page.goto("/");
    await expect(page.locator("section.home-founder")).toHaveCount(1);
    await expect(page.locator(SECTIONS), JSON.stringify(answer)).toHaveCount(0);
    await page.unroute("**/api/stats");
  }
});

test("real numbers over their floors show under Built for, in the coach's words, and the page still passes axe", async ({ page }) => {
  await page.route("**/api/stats", (route) => route.fulfill({ json: { coaches: 12, plays: 1340 } }));
  await page.goto("/");
  const band = page.getByRole("region", { name: "Who is using GridIronVault" });
  await expect(band).toBeVisible();
  await expect(band.locator("li")).toHaveText(["12 coaches saved plays here this week", "1,340 plays saved by coaches"]);

  // It sits directly under "Built for", before the tools reel.
  const order = await page.evaluate(() => {
    const at = (sel: string) => document.querySelector(sel)?.getBoundingClientRect().top ?? -1;
    return [at(".home-built"), at(".home-proof"), at("#reel")];
  });
  expect(order[0]).toBeLessThan(order[1]);
  expect(order[1]).toBeLessThan(order[2]);

  const found = (await new AxeBuilder({ page }).include(".home-proof").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations;
  expect(found.map((v) => v.id)).toEqual([]);
});

test("only the count under its floor is left off", async ({ page }) => {
  await page.route("**/api/stats", (route) => route.fulfill({ json: { coaches: 3, plays: 450 } }));
  await page.goto("/");
  const band = page.getByRole("region", { name: "Who is using GridIronVault" });
  await expect(band.locator("li")).toHaveText(["450 plays saved by coaches"]);
});

test("/pricing leaves no quote band behind either, and the home page keeps the quote slot above the plans", async ({ page }) => {
  await page.route("**/api/stats", (route) => route.fulfill({ json: { coaches: 2, plays: 31 } }));
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(SECTIONS)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "What coaches say" })).toHaveCount(0);

  // With no quote to show the home page has no band, no heading and no gap between How it works and the plans.
  await page.goto("/");
  await expect(page.locator(".home-voices")).toHaveCount(0);
  const gap = await page.evaluate(() => {
    const how = document.querySelector("#how");
    const plans = document.querySelector(".home-plans");
    return how && plans && how.nextElementSibling === plans;
  });
  expect(gap).toBe(true);
});

test("/about names the company, never the person who runs it, and the footer links to it", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto("/about");
  await expect(page).toHaveTitle(/About/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://gridiron-vault.com/about");
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

  const card = page.locator("article.about-founder");
  await expect(card.getByRole("heading", { level: 2, name: "Vaultline Sports LLC" })).toBeVisible();
  await expect(card).toContainText("built by a football coach and run through Vaultline Sports LLC, a Tennessee company");
  await expect(page.locator("body")).not.toContainText(/\bWes\b/);
  await expect(card).toContainText("The site opened on October 30, 2026");
  await expect(card.locator("img")).toHaveCount(0);

  const side = page.getByRole("complementary", { name: "Contact and links" });
  await expect(side.getByRole("link", { name: "support@gridiron-vault.com" })).toHaveAttribute("href", "mailto:support@gridiron-vault.com");
  await expect(side.getByRole("link", { name: "Help & feedback" })).toHaveAttribute("href", "/help");
  await expect(side.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
  await expect(side.getByRole("link", { name: "Terms of Use" })).toHaveAttribute("href", "/terms");
  // The company's own accounts show; no personal page appears until there is one.
  await expect(side.locator(".about-links a").first()).toHaveAttribute("href", /^https:\/\//);

  // The footer's Support column reaches it from any marketing page.
  await page.goto("/pricing");
  await page.locator("footer.mkt").getByRole("link", { name: "About us" }).click();
  await expect(page).toHaveURL(/\/about$/);
  expect(errors).toEqual([]);
});

test("/about fits a phone and the sitemap lists it @phone", async ({ page, request }) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("<loc>https://gridiron-vault.com/about</loc>");
});
