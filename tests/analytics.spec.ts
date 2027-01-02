import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { quiet } from "./helpers";

/**
 * HeyCatch product analytics was taken off the site on 2027-01-02. These cases keep it off: nothing is fetched
 * from or sent to HeyCatch, and the CSP would block it. The short links its posts used are our own redirects and stay.
 */
test.use({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" });

test("no page asks for anything from HeyCatch or keeps anything for it", async ({ page, context }) => {
  await quiet(context);
  // The SDK ignored automated browsers, so look like a coach's own browser or this would pass with the SDK in place.
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => undefined });
  });
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await page.goto("/vault");
  await page.locator(".vault-ready button").click();
  await page.waitForTimeout(3000);
  expect(asked.filter((u) => /heycatch/i.test(u))).toEqual([]);
  const kept = await page.evaluate(() => [document.cookie, ...Object.keys(localStorage)].join("|"));
  expect(kept).not.toMatch(/ph_|heycatch/i);
});

test("the CSP lets the app reach only our own address", () => {
  const csp = readFileSync("netlify.toml", "utf8").match(/Content-Security-Policy = "([^"]+)"/)![1];
  expect(csp).toContain("connect-src 'self';");
  expect(csp).not.toContain("heycatch");
});

test("the short links in _redirects send each one-character path to the home page with its campaign tags", () => {
  const rules = readFileSync("public/_redirects", "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => l.trim().split(/\s+/));
  expect(rules).toHaveLength(36);
  const platform: Record<string, string> = { x: "x", f: "facebook", i: "instagram", r: "reddit", l: "linkedin", t: "tiktok", y: "youtube", h: "threads", p: "pinterest" };
  for (const ch of "abcdefghijklmnopqrstuvwxyz0123456789") {
    const rule = rules.find((r) => r[0] === `/${ch}`);
    expect(rule, ch).toBeTruthy();
    const [, to, status] = rule!;
    expect(status).toBe("302");
    const q = new URL(to, "https://gridiron-vault.com");
    expect(q.pathname).toBe("/");
    expect(q.searchParams.get("utm_campaign")).toBe("heycatch");
    expect(q.searchParams.get("utm_content")).toBe(ch);
    expect(q.searchParams.get("utm_source")).toBe(platform[ch] ?? null);
  }
});
