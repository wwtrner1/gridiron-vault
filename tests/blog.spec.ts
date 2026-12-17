import { expect, test } from "@playwright/test";
import { quiet } from "./helpers";

/**
 * The blog's part of the app's pages. The blog itself is drawn on the server by a function (netlify/functions/blog.ts,
 * covered by tests/server/blog.server.ts) that the preview server doesn't run, so this covers what the single-page app
 * does around it: the Blog link in the marketing nav and footer, which shows only once `/blog/count.json` says there is
 * an article and is a plain link (a full page load), and the service worker keeping its hands off /blog.
 */
test.beforeEach(async ({ context }) => quiet(context));

const count = (page: import("@playwright/test").Page, status: number, body: string, type = "application/json") =>
  page.route("**/blog/count.json", (route) => route.fulfill({ status, body, contentType: type }));

test("the Blog link joins the nav and the footer's Learn column once there is an article", async ({ page }) => {
  await count(page, 200, JSON.stringify({ total: 3 }));
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText(["Designer", "How it works", "Starter plays", "Pricing", "Blog"]);
  await expect(nav.getByRole("link", { name: "Blog" })).toHaveAttribute("href", "/blog");
  const learn = page.getByRole("navigation", { name: "Learn" });
  await expect(learn.getByRole("link", { name: "Blog" })).toHaveAttribute("href", "/blog");
  // It is the same on the pricing page, which shares the nav.
  await page.goto("/pricing");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Blog" })).toBeVisible();
});

for (const [name, status, body, type] of [
  ["no article yet", 200, JSON.stringify({ total: 0 }), "application/json"],
  ["the blog is down", 500, "{}", "application/json"],
  ["an address with no blog behind it (the app's own page)", 200, "<!doctype html><title>x</title>", "text/html"],
  ["an answer that isn't a count", 200, JSON.stringify({ total: "many" }), "application/json"],
] as const) {
  test(`no Blog link while ${name}`, async ({ page }) => {
    await count(page, status, body, type);
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Pricing" })).toBeVisible();
    await expect(nav.getByRole("link")).toHaveText(["Designer", "How it works", "Starter plays", "Pricing"]);
    await expect(page.getByRole("link", { name: "Blog", exact: true })).toHaveCount(0);
  });
}

test("the service worker never answers /blog from the app shell", async ({ page }) => {
  const worker = await (await page.request.get("/sw.js")).text();
  expect(worker).toMatch(/url\.pathname === "\/blog" \|\| url\.pathname\.startsWith\("\/blog\/"\)\) return;/);
});

test("the sitemap file stays static (the edge function adds /blog once there are articles)", async ({ page }) => {
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap).not.toContain("/blog");
});
