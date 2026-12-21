import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { quiet, signIn } from "./helpers";

/**
 * HeyCatch product analytics (`main.tsx`, `lib/heycatch.ts`, `lib/analytics.ts`, `components/AnalyticsIdentity.tsx`). The SDK
 * ignores automated browsers, so each test hides the automation flag the way a real browser would show it and
 * answers `https://in.heycatch.ai` itself: nothing here reaches the real service. What is checked is what a
 * coach's browser puts on the wire.
 */
test.beforeEach(async ({ context }) => {
  await quiet(context);
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    // Playwright's headless shell (what CI runs) lists "HeadlessChrome" in userAgentData.brands, which the SDK
    // also reads as a bot. Firefox and Safari have no such list, so hiding it is a browser a coach could have.
    Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => undefined });
  });
});
// The SDK also drops events from a browser that calls itself headless.
test.use({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" });

type Sent = { event: string; properties: Record<string, unknown> };

/** Answers the ingest host and keeps every event it was sent, plus the raw text of each request. */
async function collect(context: BrowserContext) {
  const events: Sent[] = [];
  const bodies: string[] = [];
  await context.route("https://in.heycatch.ai/**", async (route) => {
    const buf = route.request().postDataBuffer();
    if (buf) {
      let text: string;
      try {
        text = gunzipSync(buf).toString();
      } catch {
        text = buf.toString();
      }
      bodies.push(text);
      try {
        const sent = JSON.parse(text) as { batch?: Sent[] } & Partial<Sent>;
        events.push(...(sent.batch ?? (sent.event ? [sent as Sent] : [])));
      } catch {
        /* not JSON: still in bodies */
      }
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"status":1}' });
  });
  return { events, bodies };
}

const urls = (events: Sent[], name = "$pageview") => events.filter((e) => e.event === name).map((e) => String(e.properties.$current_url));

/** A page view for an address the page is moved to without a reload (the SDK follows the history). */
async function moveTo(page: Page, path: string) {
  await page.evaluate((p) => history.pushState({}, "", p), path);
}

test("it starts, counts the first page view and says which SDK is running", async ({ page, context }) => {
  const logs: string[] = [];
  page.on("console", (m) => logs.push(m.text()));
  const { events } = await collect(context);
  await page.goto("/vault");
  await expect.poll(() => urls(events)).toContain("http://localhost:4173/vault");
  const view = events.find((e) => e.event === "$pageview")!;
  expect(view.properties.heycatch_project_key).toBe("hck_pk_Z8Qg42B8QGicD-r8tUSB5gZqWyP6XIZs");
  expect(view.properties.heycatch_framework).toBe("vite-react");
  expect(view.properties.heycatch_agent).toBe("claude-code");
  // A published build: "(prod)" and a plain x.y.z, never a dev tag.
  expect(logs.find((l) => l.includes("[HeyCatch]"))).toMatch(/SDK v\d+\.\d+\.\d+ \(prod\) initialized → https:\/\/in\.heycatch\.ai/);
});

test("nothing after a # leaves the browser, so an emailed sign-in code stays home", async ({ page, context }) => {
  const { events, bodies } = await collect(context);
  // The way a reset email lands: the code rides in the address after a #.
  await page.goto("/#recovery_token=SECRETCODE");
  await expect.poll(() => urls(events).length).toBeGreaterThan(0);
  // And a move to another screen with a #, which the SDK counts as a page view of its own.
  await moveTo(page, "/pricing#confirmation_token=OTHERCODE&carry=PACKEDPLAYS");
  await expect.poll(() => urls(events)).toContain("http://localhost:4173/pricing");
  await page.waitForTimeout(1500);
  expect(bodies.join("\n")).not.toMatch(/SECRETCODE|OTHERCODE|PACKEDPLAYS|recovery_token|confirmation_token/);
  expect(urls(events).every((u) => !u.includes("#"))).toBe(true);
});

test("a player link and a family sign-up link go out without their code", async ({ page, context }) => {
  const { events, bodies } = await collect(context);
  await page.goto("/vault");
  await expect.poll(() => urls(events).length).toBeGreaterThan(0);
  await moveTo(page, "/team/K3x9TqLm2w");
  await moveTo(page, "/join/AbC123xyz");
  await expect.poll(() => urls(events)).toEqual(expect.arrayContaining(["http://localhost:4173/team/:token", "http://localhost:4173/join/:token"]));
  expect(bodies.join("\n")).not.toMatch(/K3x9TqLm2w|AbC123xyz/);
});

test("a click is counted on the Vault, and never on a screen with players' names on it", async ({ page, context }) => {
  const { events, bodies } = await collect(context);
  await page.goto("/roster");
  await expect(page.locator("h1")).toHaveText("My team");
  await page.getByRole("button", { name: "Add player" }).click();
  const form = page.getByRole("dialog", { name: "Add a player" });
  await form.getByLabel("First name").fill("Zebulon");
  await form.getByLabel("Last name").fill("Quackenbush");
  await form.getByLabel("Jersey #").fill("88");
  await form.getByRole("button", { name: "Add player", exact: true }).click();
  await page.getByRole("button", { name: "Open Zebulon Quackenbush" }).click();
  await page.keyboard.press("Escape");
  // The page views of the roster count; the clicks on it do not.
  await expect.poll(() => urls(events)).toContain("http://localhost:4173/roster");
  await page.waitForTimeout(2500);
  expect(events.filter((e) => e.event === "$autocapture")).toHaveLength(0);
  expect(bodies.join("\n")).not.toContain("Quackenbush");

  // On the Vault a click is an ordinary click event.
  await page.goto("/vault");
  await page.locator(".vault-ready button").click();
  await expect.poll(() => events.filter((e) => e.event === "$autocapture").length).toBeGreaterThan(0);
});

test("a browser that sends Do Not Track sends nothing and keeps nothing", async ({ page, context }) => {
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "doNotTrack", { get: () => "1" }));
  let sends = 0;
  await context.route("https://in.heycatch.ai/**", (route) => {
    sends++;
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.goto("/vault");
  await page.locator(".vault-ready button").click();
  await page.waitForTimeout(3000);
  expect(sends).toBe(0);
  const kept = await page.evaluate(() => [document.cookie, ...Object.keys(localStorage)].join("|"));
  expect(kept).not.toMatch(/ph_|heycatch/i);
});

test("after sign-in only the account's id is sent, never the email or name", async ({ page, context }) => {
  await signIn(context, () => undefined);
  const { events, bodies } = await collect(context);
  await page.goto("/vault");
  await expect.poll(() => events.some((e) => e.event === "$identify" && e.properties.distinct_id === "u1")).toBe(true);
  await page.waitForTimeout(1500);
  expect(bodies.join("\n")).not.toMatch(/coach@example\.com/);
});

test("the SDK is its own file, not part of the first download", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const entry = html.match(/<script[^>]+src="(\/assets\/index-[^"]+\.js)"/)![1];
  const first = await (await request.get(entry)).text();
  // The entry file holds our small loader and the project key, but none of the SDK (its ingest host and its
  // log line live in the SDK's own file, which is fetched beside the app).
  expect(first).toContain("hck_pk_");
  expect(first).not.toContain("in.heycatch.ai");
  expect(first).not.toContain("[HeyCatch]");
  expect(html).not.toMatch(/modulepreload[^>]+heycatch/i);
});

test("the CSP lets the SDK reach its ingest host, and nothing else new", () => {
  const toml = readFileSync("netlify.toml", "utf8");
  const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)![1];
  expect(csp).toMatch(/connect-src 'self' https:\/\/in\.heycatch\.ai;/);
  expect(csp.replace(/connect-src[^;]*;/, "")).not.toContain("heycatch");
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
