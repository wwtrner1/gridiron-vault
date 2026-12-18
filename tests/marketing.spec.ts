import { expect, test } from "@playwright/test";
import { errorsOf, quiet } from "./helpers";

/**
 * The marketing chrome: the home page's nav and its How it works jump, the
 * hero's two ways in, the plans teaser, the footer's four columns with every
 * guide link landing on a real static page (served before the app, with no
 * script but the JSON-LD so the CSP holds), and the sitemap and robots file
 * naming every guide.
 */
test.beforeEach(async ({ context }) => quiet(context));

// The guides the footer's Learn column links to, then the ones reached from the guides hub and each other.
const FOOTER_GUIDES = [
  "/guides/flag-football-play-designer/",
  "/guides/7v7-football-play-designer/",
  "/guides/youth-flag-football-plays/",
  "/guides/flag-football-wristband-maker/",
  "/guides/flag-football-plays-vs-zone/",
  "/guides/flag-football-plays-vs-man/",
  "/guides/flag-football-red-zone-plays/",
  "/guides/beat-the-blitz-flag-football/",
  "/guides/flag-football-install-plan/",
  "/guides/flag-football-glossary/",
  "/guides/gridironvault-vs-football-play-card/",
  "/guides/gridironvault-vs-firstdown-playbook/",
];
const MORE_GUIDES = [
  "/guides/youth-flag-football-playbook-maker/",
  "/guides/7v7-football-plays/",
  "/guides/flag-football-formations/",
];
const GUIDES = [...FOOTER_GUIDES, ...MORE_GUIDES];

test("the home page's nav, hero, plans and footer link where they say, every guide is a real page, and the sitemap lists them", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText(["Designer", "How it works", "Starter plays", "Pricing"]);
  await expect(nav.getByRole("link", { name: "Designer" })).toHaveAttribute("href", "/build");
  await expect(nav.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/signin");

  // The hero offers the Designer and the starters; the plans teaser and the closing call go to pricing and the Designer.
  const hero = page.locator("section").filter({ has: page.locator("#hero-h") });
  await expect(hero.getByRole("link", { name: "Start drawing — it is free" })).toHaveAttribute("href", "/build");
  await expect(hero.getByRole("link", { name: "Browse the starter plays" })).toHaveAttribute("href", "/starters");
  await expect(hero.getByRole("link", { name: "Watch the 20-second tour" })).toHaveAttribute("href", "/#reel");
  // The coverage check leads: the claim sits above the h1, and the lede's second sentence is the check.
  await expect(hero.locator(".home-hero-claim")).toHaveText("For flag coaches: every pass play tested against Cover 1, 2, 3 and man");
  expect(await hero.locator(".home-hero-claim, #hero-h").evaluateAll((els) => els.map((e) => e.id || e.className))).toEqual(["home-hero-claim", "hero-h"]);
  await expect(hero.locator(".home-hero-lede")).toContainText(/football coaches\. Run the Coverage check on any pass play/);
  // The first screen says what a new account gets, and its link opens the Create account tab (tests/signup-path.spec.ts).
  await expect(hero.getByRole("link", { name: "Start your 14-day trial" })).toHaveAttribute("href", "/signin?tab=up");
  await expect(page.getByRole("heading", { name: "Start free, upgrade when it earns it" })).toBeVisible();
  await expect(page.locator("section").filter({ has: page.locator("#plans-h") }).locator('a[href="/pricing"]').first()).toBeVisible();
  await expect(page.locator("section").filter({ has: page.locator("#cta-h") }).locator('a[href="/build"]')).toHaveCount(1);

  // The hero's play runs itself (the players leave their spots), with three floating notes that are decoration only.
  const play = hero.getByRole("img", { name: /Flood.*diagram/ });
  await expect(play).toBeVisible();
  const spot = () => play.locator("g[data-kind='player']").last().getAttribute("transform");
  const first = await spot();
  await expect.poll(spot, { timeout: 8000 }).not.toBe(first);
  await expect(hero.locator(".home-float")).toHaveCount(3);
  for (const f of await hero.locator(".home-float").all()) await expect(f).toHaveAttribute("aria-hidden", "true");

  // The tools reel: a clip of the app that starts silent, with a narrator one press away and its seven parts listed in words (each a button that seeks the video), fetched only when it is on screen.
  const reel = page.locator("section").filter({ has: page.locator("#reel-h") });
  await expect(reel.getByRole("heading", { name: "The whole Vault in 20 seconds" })).toBeVisible();
  await expect(reel.locator(".home-reel-list li")).toHaveText(["01Draw plays in seconds", "02Teach it in the Film Room, even in 3D", "03Check it against any coverage", "04Print wristbands and call sheets", "05Plan practice from the Drill Vault", "06Run your roster and depth chart", "07Ask Griddy"]);
  const video = reel.locator("video");
  await expect(video).toHaveAttribute("preload", "none");
  await expect(video).toHaveJSProperty("muted", true);
  await expect(video).toHaveAttribute("controls", "");
  for (const file of ["/clips/home-reel.webm", "/clips/home-reel.mp4", "/clips/home-reel.jpg"]) expect((await page.request.get(file)).status(), file).toBe(200);
  await video.scrollIntoViewIfNeeded();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0), { timeout: 10000 }).toBe(true);
  // The frame slides into place first: a press while it is still moving makes the test's browser scroll the clip away, which floats it early.
  await reel.locator(".home-reel-frame").evaluate((el) => Promise.all(el.getAnimations().map((x) => x.finished)));
  // The narrator is off until the visitor asks for him.
  const sound = reel.getByRole("button", { name: "Turn the sound on" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await sound.click();
  await expect(video).toHaveJSProperty("muted", false);
  await expect(reel.getByRole("button", { name: "Sound: on" })).toHaveAttribute("aria-pressed", "true");
  await reel.getByRole("button", { name: "Sound: on" }).click();
  await expect(video).toHaveJSProperty("muted", true);
  // The floating window: once the clip has played, it follows the visitor down the page in a corner, still playing, until they close it.
  const float = page.getByRole("region", { name: "Floating video of the tools" });
  await expect(float).toHaveCount(0);
  await page.locator("footer").scrollIntoViewIfNeeded();
  await expect(float).toBeVisible();
  await expect(float).toBeInViewport();
  await expect(video).toBeInViewport();
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
  await expect(float.getByRole("button", { name: "Turn the sound on" })).toBeVisible();
  // Back to the video puts it in its place on the page again.
  await float.getByRole("button", { name: "Back to the video" }).click();
  await expect(float).toHaveCount(0);
  await expect(reel.locator(".home-reel-frame")).toBeInViewport();
  // Closed, it stops and stays away until the visitor comes back to the clip.
  await page.locator("footer").scrollIntoViewIfNeeded();
  await float.getByRole("button", { name: "Close the floating video" }).click();
  await expect(float).toHaveCount(0);
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

  // How it works jumps down the page to its section.
  await nav.getByRole("link", { name: "How it works" }).click();
  await expect(page).toHaveURL(/\/#how$/);
  await expect(page.locator("#how")).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Four steps, about five minutes" })).toBeVisible();

  // The footer: four columns, and the guides as plain page links (not router links).
  const footer = page.locator("footer.mkt");
  await expect(footer.getByRole("heading", { level: 3 })).toHaveText(["Product", "Learn", "Account", "Support"]);
  await expect(footer.getByRole("navigation", { name: "Product" }).getByRole("link")).toHaveText(["Designer", "Call Sheet", "The Vault", "Playbooks"]);
  await expect(footer.getByRole("navigation", { name: "Support" }).getByRole("link")).toHaveText(["About the founder", "Contact us", "Tell us what to improve →", "Privacy Policy", "Terms of Use"]);
  const learn = footer.getByRole("navigation", { name: "Learn" });
  await expect(learn.locator('a[href^="/guides/"]')).toHaveCount(FOOTER_GUIDES.length);
  for (const g of FOOTER_GUIDES) await expect(learn.locator(`a[href="${g}"]`)).toHaveCount(1);

  // Partnerships and Follow us above the footer: Reach out goes to the partners form, the socials open in a new tab.
  const connect = page.getByRole("region", { name: "Partnerships and social" });
  await expect(connect.getByRole("heading", { level: 2 })).toHaveText(["Partnerships", "Follow us"]);
  await expect(connect.getByRole("link", { name: "Reach out" })).toHaveAttribute("href", "/partners#contact");
  const socials = connect.getByRole("listitem").getByRole("link");
  await expect(socials).toHaveCount(6);
  for (const a of await socials.all()) await expect(a).toHaveAttribute("target", "_blank");
  await expect(connect.getByRole("link", { name: /YouTube/ })).toHaveAttribute("href", "https://www.youtube.com/@grid1ron-vault");
  await expect(connect.getByRole("link", { name: /LinkedIn/ })).toHaveAttribute("href", "https://www.linkedin.com/company/gridiron-vault");
  await expect(connect.getByRole("link", { name: /^X/ })).toHaveAttribute("href", "https://x.com/grid1ronvault");
  expect((await page.request.get("/partners/")).status()).toBe(200);
  expect(errors).toEqual([]);

  // Every guide (and the hub) is a real static page with a title, the shared stylesheet and no script but the JSON-LD.
  for (const path of ["/guides/", ...GUIDES]) {
    const res = await page.request.get(path);
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    expect(html, path).toContain("<title>");
    expect(html, path).toContain("guides.css");
    expect(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, ""), path).not.toMatch(/<script/);
  }
  await page.goto("/guides/flag-football-glossary/");
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator('a[href="/starters"]').first()).toBeVisible();

  // The sitemap names the hub and every guide; robots.txt points at it.
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  for (const g of ["/guides/", ...GUIDES]) expect(sitemap).toContain(`<loc>https://gridiron-vault.com${g}</loc>`);
  expect(await (await page.request.get("/robots.txt")).text()).toContain("Sitemap: https://gridiron-vault.com/sitemap.xml");
});

test("the hero says who GridIronVault is for and the Built for strip says who it is not for", async ({ page }) => {
  await page.goto("/");
  // The first screen names the audience in the line under the headline, not only in the strip below it (audit D2).
  const hero = page.locator("section").filter({ has: page.locator("#hero-h") });
  await expect(hero.locator(".home-hero-lede")).toContainText("the playbook studio for football coaches");
  const built = page.getByRole("region", { name: "Built for" });
  await expect(built.locator("li")).toHaveText(["Rec leagues", "Travel teams", "School programs", "Youth coaches", "Players learning the tree"]);
  await expect(built.locator(".home-built-not")).toHaveText("Not for live stat-keeping or league standings. GridIronVault is where you draw, teach and print plays.");
});

test("search and share tags: the share card on app pages, every public page in the sitemap, guides preload their fonts", async ({ page }) => {
  await page.goto("/pricing");
  const card = "https://gridiron-vault.com/social-card.png";
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", card);
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", card);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  expect((await page.request.get("/social-card.png")).status()).toBe(200);

  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  for (const p of ["/", "/pricing", "/starters", "/tutorials", "/help", "/privacy", "/terms"]) {
    expect(sitemap, p).toContain(`<loc>https://gridiron-vault.com${p}</loc>`);
  }

  // Each guide preloads the body and headline fonts, and sizes their stand-ins so nothing jumps when they arrive.
  for (const path of ["/guides/", ...GUIDES]) {
    const html = await (await page.request.get(path)).text();
    expect(html, path).toContain('rel="preload" href="/fonts/barlow-400.woff2"');
    expect(html, path).toContain('rel="preload" href="/fonts/saira-condensed-800.woff2"');
  }
  const fonts = await (await page.request.get("/fonts/fonts.css")).text();
  expect(fonts).toContain('font-family: "Saira Condensed Fallback"');
  expect(fonts).toContain('font-family: "Barlow Fallback"');
});

test("a guide's closing button and link don't overlap on a phone, and the header keeps its height while the fonts load", async ({ browser }) => {
  for (const fonts of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 360, height: 760 } });
    const page = await context.newPage();
    if (!fonts) await page.route("**/*.woff2", (r) => r.abort());
    await page.goto("/guides/flag-football-plays-vs-zone/");
    if (fonts) await page.evaluate(() => document.fonts.ready);
    const btn = await page.locator(".g-cta .g-btn").boundingBox();
    const link = await page.locator(".g-cta .g-link").boundingBox();
    const apart = btn!.y + btn!.height <= link!.y || link!.x >= btn!.x + btn!.width;
    expect(apart, `button ${JSON.stringify(btn)} link ${JSON.stringify(link)}`).toBe(true);
    expect(link!.height).toBeGreaterThanOrEqual(24);
    // One row of header with the stand-in font as with the real one (it used to wrap to two and push the page down).
    expect(await page.locator(".g-top").evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(110);
    await context.close();
  }
});

// The flag, 7-on-7 and youth pages (2026-12-05) are search landings: each ends in the free designer, draws its own
// diagrams with names a screen reader can read, keeps its FAQ in step with its JSON-LD and fits a 360 px phone.
const LANDING_PAGES: { path: string; h1: RegExp; diagrams: number }[] = [
  { path: "/guides/flag-football-play-designer/", h1: /flag football play designer/i, diagrams: 1 },
  { path: "/guides/7v7-football-play-designer/", h1: /7-on-7 football play designer/i, diagrams: 2 },
  { path: "/guides/youth-flag-football-playbook-maker/", h1: /youth flag football playbook maker/i, diagrams: 0 },
  { path: "/guides/youth-flag-football-plays/", h1: /plays for kids/i, diagrams: 5 },
  { path: "/guides/flag-football-wristband-maker/", h1: /wristband maker/i, diagrams: 0 },
  { path: "/guides/7v7-football-plays/", h1: /7-on-7 football plays/i, diagrams: 5 },
  { path: "/guides/flag-football-formations/", h1: /formations/i, diagrams: 5 },
  { path: "/guides/gridironvault-vs-football-play-card/", h1: /GridIronVault vs Football Play Card/, diagrams: 0 },
  { path: "/guides/gridironvault-vs-firstdown-playbook/", h1: /GridIronVault vs FirstDown PlayBook/, diagrams: 0 },
];

test("the flag, 7-on-7 and youth pages end in the free designer, name their diagrams, match their FAQ data and fit a phone", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await context.newPage();
  for (const l of LANDING_PAGES) {
    await page.goto(l.path);
    await expect(page.locator("h1"), l.path).toHaveCount(1);
    await expect(page.locator("h1"), l.path).toHaveText(l.h1);
    // The call to action opens the designer, which needs no account.
    await expect(page.locator(".g-cta .g-btn"), l.path).toHaveAttribute("href", "/build");
    await expect(page.locator('.g-top a.g-btn[href="/build"]'), l.path).toHaveCount(1);
    // Every diagram is an image with a name; a table that could scroll can be reached by keyboard.
    const figures = page.locator("figure svg");
    await expect(figures, l.path).toHaveCount(l.diagrams);
    for (const svg of await figures.all()) {
      await expect(svg).toHaveAttribute("role", "img");
      expect(((await svg.getAttribute("aria-label")) ?? "").length, l.path).toBeGreaterThan(20);
    }
    for (const region of await page.locator(".g-scroll").all()) await expect(region).toHaveAttribute("tabindex", "0");
    // The page fits the phone: nothing makes it scroll sideways.
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${l.path} scrolls sideways by ${over}px`).toBeLessThanOrEqual(0);
    // The FAQ in the JSON-LD is the FAQ on the page, question for question.
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    const faq = ld.map((t) => JSON.parse(t)).find((j) => j["@type"] === "FAQPage");
    const asked: string[] = faq.mainEntity.map((q: { name: string }) => q.name);
    expect(asked.length, l.path).toBeGreaterThanOrEqual(4);
    expect(await page.locator(".g-faq summary").allTextContents(), l.path).toEqual(asked);
    // The links to other guides all land on real pages.
    for (const href of new Set(await page.locator('main a[href^="/guides/"]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? "")))) {
      expect((await page.request.get(href)).status(), `${l.path} links to ${href}`).toBe(200);
    }
  }
  await context.close();
});

test("the home page doesn't download the tool screens for offline use until a tool is opened", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await page.goto("/");
  await page.waitForTimeout(5000);
  expect(asked.filter((u) => /\/assets\/(jspdf|scanPdf|Builder)-/.test(u))).toEqual([]);
  await page.goto("/vault");
  await expect.poll(() => asked.some((u) => /\/assets\/jspdf/.test(u)), { timeout: 20_000 }).toBe(true);
});

test("the /partners page is a static page with our own fonts, its own script and the partner form", async ({ page }) => {
  const errors = errorsOf(page);
  const res = await page.request.get("/partners/");
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain("<title>Partner with GridIronVault: reach football coaches</title>");
  expect(html).toContain("Vaultline Sports LLC");
  expect(html).not.toContain("fonts.googleapis.com");
  // Only our own script file and JSON-LD (data, never run); nothing inline, so the CSP holds.
  expect(html.match(/<script[^>]*>/g)).toEqual(['<script src="/partners/partners.js" defer>', '<script type="application/ld+json">']);
  // Links to the site's own pages, so the page isn't a dead end for a crawler.
  for (const href of ['href="/build"', 'href="/about"', 'href="/pricing"', 'href="/guides/"', 'href="/help"']) expect(html).toContain(href);
  await page.goto("/partners/");
  await expect(page.locator("h1")).toContainText("where the play gets called");
  await expect(page.locator("#partner-form")).toHaveAttribute("action", "/__forms.html");
  await expect(page.locator('#partner-form input[name="form-name"]')).toHaveValue("partner-inquiry");
  expect(errors).toEqual([]);

  // The forms page declares the partner form for Netlify, and the sitemap names the page.
  expect(await (await page.request.get("/__forms.html")).text()).toContain('name="partner-inquiry"');
  expect(await (await page.request.get("/sitemap.xml")).text()).toContain("<loc>https://gridiron-vault.com/partners</loc>");
});
