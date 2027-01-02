import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import pageMetadata from "../../netlify/edge-functions/page-metadata.ts";
import { OFFERS, PUBLIC_TIERS, TRIAL_WORDS } from "../../src/lib/plan.ts";
import { PRICING_FAQ } from "../../src/lib/pricingFaq.ts";
import { MARKED_UP_OFFERS, jsonLdScript, pageJsonLd, pricingFaqPage, webAppOffers } from "../../src/lib/structuredData.ts";

/**
 * What crawlers and AI assistants read about the plans: the offers in index.html's JSON-LD, the FAQPage the edge function
 * puts on /pricing, and public/llms.txt. Each is held to plan.ts and pricingFaq.ts so none can say a price the page doesn't.
 */
const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const html = read("index.html");
const llms = read("public/llms.txt");
const sitemap = read("public/sitemap.xml");

/** Every typed thing in a page's JSON-LD blocks, with index.html's @graph opened up. */
const ldThings = (page: string): Array<Record<string, any>> =>
  [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => {
    const data = JSON.parse(m[1]);
    return data["@graph"] ?? [data];
  });
const webApp = ldThings(html).find((b) => b["@type"] === "WebApplication");

test("home page: the WebApplication offers are every plan and always-on way to pay on /pricing", () => {
  assert.ok(webApp, "index.html has a WebApplication block");
  // index.html is static, so this is the drift guard: change a price in plan.ts and this fails until the page is updated.
  assert.deepEqual(webApp.offers, JSON.parse(JSON.stringify(webAppOffers())));
  const prices = webApp.offers.map((o: { name: string; price: string }) => [o.name, o.price]);
  assert.deepEqual(prices, [
    ["Sideline", "0"],
    ["Head Coach", "12.90"],
    ["Staff", "30.75"],
    ["Program", "83.25"],
    ["Season Pass", "30.75"],
    ["Staff yearly", "261.75"],
    ["Program yearly", "734.25"],
  ]);
});

test("offers: dollars, before tax, pointing at the page that shows them", () => {
  for (const o of webAppOffers() as Array<Record<string, any>>) {
    assert.equal(o.priceCurrency, "USD");
    assert.equal(o.url, "https://gridiron-vault.com/pricing");
    assert.match(o.price, /^\d+(\.\d\d)?$/);
    assert.equal(o.priceSpecification.price, o.price);
    assert.equal(o.priceSpecification.valueAddedTaxIncluded, false);
  }
  // The monthly plans carry a month, the yearly ones a year, the Season Pass and Sideline neither.
  const byName = Object.fromEntries((webAppOffers() as Array<Record<string, any>>).map((o) => [o.name, o]));
  assert.equal(byName["Head Coach"].priceSpecification.referenceQuantity.unitCode, "MON");
  assert.equal(byName["Staff yearly"].priceSpecification.referenceQuantity.unitCode, "ANN");
  assert.equal(byName["Season Pass"].priceSpecification.referenceQuantity, undefined);
  assert.equal(byName["Season Pass"].eligibleDuration.value, 4);
  assert.equal(byName.Sideline.priceSpecification.referenceQuantity, undefined);
});

test("offers: only what the page always shows is marked up", () => {
  // Founding and Head Coach yearly show on /pricing only some of the time, so they stay out of the markup.
  const marked = new Set<string>(MARKED_UP_OFFERS);
  assert.ok(!marked.has("founding") && !marked.has("yearly"));
  for (const id of MARKED_UP_OFFERS) assert.ok(OFFERS.some((o) => o.id === id), `${id} is an offer in plan.ts`);
});

test("pricing page: the FAQPage carries the five questions the page shows, word for word", () => {
  const page = pricingFaqPage() as { "@type": string; mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }> };
  assert.equal(page["@type"], "FAQPage");
  assert.equal(PRICING_FAQ.length, 5);
  assert.deepEqual(page.mainEntity.map((q) => q.name), PRICING_FAQ.map((f) => f.q));
  assert.deepEqual(page.mainEntity.map((q) => q.acceptedAnswer.text), PRICING_FAQ.map((f) => f.a));
  const kinds = (path: string) => pageJsonLd(path).map((b) => (b as { "@type": string })["@type"]);
  assert.deepEqual(kinds("/pricing"), ["WebPage", "BreadcrumbList", "FAQPage"]);
  assert.deepEqual(kinds("/pricing/"), ["WebPage", "BreadcrumbList", "FAQPage"]);
  // Every public page says what kind of page it is (and, past the front page, where it sits); tool screens say nothing.
  assert.deepEqual(kinds("/"), ["WebPage"]);
  assert.deepEqual(kinds("/concepts"), ["CollectionPage", "BreadcrumbList"]);
  assert.deepEqual(kinds("/about"), ["AboutPage", "BreadcrumbList"]);
  assert.deepEqual(kinds("/help"), ["ContactPage", "BreadcrumbList"]);
  assert.deepEqual(kinds("/privacy"), ["WebPage", "BreadcrumbList"]);
  for (const path of ["/build", "/vault", "/account"]) assert.deepEqual(pageJsonLd(path), [], path);
  // The page's name and description are the ones in its head.
  const pricing = pageJsonLd("/pricing")[0] as { name: string; description: string; url: string; isPartOf: { "@id": string } };
  assert.equal(pricing.url, "https://gridiron-vault.com/pricing");
  assert.equal(pricing.isPartOf["@id"], "https://gridiron-vault.com/#website");
});

test("a JSON-LD block can't be closed early by the text inside it", () => {
  const tag = jsonLdScript({ text: "</script><b>x</b>" });
  assert.equal((tag.match(/<\/script>/g) ?? []).length, 1);
  assert.equal(JSON.parse(tag.replace(/^<script[^>]*>|<\/script>$/g, "")).text, "</script><b>x</b>");
});

/** Runs the edge function as Netlify does: the app shell comes from context.next(). */
async function crawl(path: string): Promise<string> {
  const context = { next: async () => new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }) };
  const res = (await pageMetadata(new Request(`https://gridiron-vault.com${path}`), context as never)) as Response;
  assert.equal(res.status, 200);
  return res.text();
}

const ldTypes = (page: string) => ldThings(page).map((b) => b["@type"]);

test("edge function: /pricing is served with the FAQPage, with no browser script needed", async () => {
  const page = await crawl("/pricing");
  assert.deepEqual(ldTypes(page).sort(), ["BreadcrumbList", "FAQPage", "Organization", "WebApplication", "WebPage", "WebSite"]);
  for (const f of PRICING_FAQ) assert.ok(page.includes(JSON.stringify(f.q).slice(1, -1)), f.q);
  assert.equal((page.match(/<title>/g) ?? []).length, 1);
  assert.ok(page.includes('<link rel="canonical" href="https://gridiron-vault.com/pricing" />'));
  // The page's own words sit in #root for a crawler that never runs React (src/lib/crawlPages.ts).
  assert.ok(page.includes('<div id="root"><div class="crawl">'));
});

test("edge function: tool screens keep only the markup every page shares; public pages add their own", async () => {
  for (const path of ["/build", "/account"]) {
    assert.deepEqual(ldTypes(await crawl(path)).sort(), ["Organization", "WebApplication", "WebSite"], path);
  }
  assert.deepEqual(ldTypes(await crawl("/")).sort(), ["Organization", "WebApplication", "WebPage", "WebSite"]);
  assert.deepEqual(ldTypes(await crawl("/concepts")).sort(), ["BreadcrumbList", "CollectionPage", "Organization", "WebApplication", "WebSite"]);
});

test("llms.txt: names the product, the trial and every price the same as plan.ts", () => {
  assert.ok(llms.startsWith("# GridIronVault\n"));
  assert.ok(llms.includes(TRIAL_WORDS.long));
  const line = (name: string) => {
    const found = llms.split("\n").find((l) => l.startsWith(`- ${name}:`));
    assert.ok(found, `llms.txt has a ${name} line`);
    return found;
  };
  const tiers = Object.fromEntries(PUBLIC_TIERS.map((t) => [t.id, t]));
  assert.ok(line("Sideline").includes(`${tiers.free.price}.`));
  assert.ok(line("Head Coach").includes(`${tiers.solo.price} per month`));
  assert.ok(line("Staff").includes(`${tiers.crew.price} per month`));
  assert.ok(line("Program").includes(`${tiers.program.price} per month`));
  const offer = (id: string) => OFFERS.find((o) => o.id === id)!;
  assert.ok(line("Staff").includes(`${offer("staff-yearly").price} per year`));
  assert.ok(line("Program").includes(`${offer("program-yearly").price} per year`));
  assert.ok(line("Season Pass").includes(`${offer("season").price}, paid once`));
  assert.ok(line("Founding rate").includes(`${offer("founding").price} per month`));
});

test("llms.txt: every page it links to is a real page on the site", () => {
  const urls = [...llms.matchAll(/\]\((https:\/\/gridiron-vault\.com[^)\s]*)\)/g)].map((m) => m[1]);
  assert.ok(urls.length >= 15);
  // The designer (/build) is an app screen the sitemap leaves out; every other link must be in the sitemap.
  const inSitemap = (u: string) => sitemap.includes(`<loc>${u}</loc>`) || sitemap.includes(`<loc>${u.replace(/\/$/, "")}</loc>`);
  for (const u of urls.filter((x) => x !== "https://gridiron-vault.com/build")) assert.ok(inSitemap(u), `${u} is in public/sitemap.xml`);
  assert.ok(urls.includes("https://gridiron-vault.com/pricing"));
});
