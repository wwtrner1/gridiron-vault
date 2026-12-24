import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import pageMetadata from "../../netlify/edge-functions/page-metadata.ts";
import { APP_ROUTES, isAppRoute } from "../../src/lib/appRoutes.ts";
import { CONCEPTS, PUBLIC_CONCEPTS, PUBLIC_LOOK } from "../../src/lib/concepts.ts";
import {
  CONCEPT_LINES,
  CRAWL_PAGES,
  ELEVEN_FORMATION_COUNT,
  ELEVEN_STARTER_COUNT,
  STARTER_COUNT,
  crawlNotFound,
  crawlPage,
} from "../../src/lib/crawlPages.ts";
import { PUBLIC_PAGES, getPageMetadata } from "../../src/lib/pageMetadata.ts";
import { STARTERS, starterGame } from "../../src/lib/starters.ts";
import { ELEVEN_FORMATIONS } from "../../src/lib/types.ts";
import { SOCIALS } from "../../src/lib/site.ts";

/**
 * What a crawler that doesn't run the app reads (site audit, 2026-12-17): every public page's own h1, words and links
 * inside #root, a real 404 for an address the app has no screen for, and dated sitemap entries. The copy is held to
 * the React pages it stands in for, so the two can't drift apart without a failing test.
 */
const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const shell = read("index.html");
const sitemap = read("public/sitemap.xml");

async function serve(path: string): Promise<Response> {
  const context = { next: async () => new Response(shell, { headers: { "content-type": "text/html; charset=utf-8" } }) };
  return (await pageMetadata(new Request(`https://gridiron-vault.com${path}`), context as never)) as Response;
}

/** The words of a piece of HTML or JSX, lowercased, without tags, braces or punctuation. */
const words = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, " ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");

const between = (html: string, open: string, close: string) => {
  const start = html.indexOf(open);
  assert.ok(start >= 0, `${open} is in the page`);
  return html.slice(start + open.length, html.indexOf(close, start));
};

test("app routes: the list the edge function knows is every <Route path> in App.tsx", () => {
  const app = read("src/App.tsx");
  const paths = [...app.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== "*");
  assert.deepEqual([...APP_ROUTES].sort(), paths.sort());
  // Placeholder screens are routes too; there are none today, so a new one has to be added to APP_ROUTES as well.
  assert.match(read("src/pages/ComingSoon.tsx"), /export const COMING_SOON: Record<string, Screen> = \{\};/);
});

test("app routes: matched like React Router (any case, a trailing slash, one segment per :param)", () => {
  for (const path of ["/", "/index.html", "/build", "/build/", "/BUILD", "/build/abc-123", "/team/x9y8", "/roster/text", "/pricing/"]) {
    assert.ok(isAppRoute(path), path);
  }
  for (const path of ["/nope", "/build/a/b", "/team", "/roster/text/more", "/pricing.html", "/guides-old"]) {
    assert.ok(!isAppRoute(path), path);
  }
});

test("edge function: an address the app has no screen for is a real 404 with the not-found copy", async () => {
  const res = await serve("/this-is-not-a-page");
  assert.equal(res.status, 404);
  const page = await res.text();
  assert.ok(page.includes("<h1>That page is not in the book</h1>"));
  assert.ok(page.includes('<meta name="robots" content="noindex" />'));
  assert.ok(!page.includes('rel="canonical"'));
  // The app still loads, so a coach with JavaScript sees the app's own not-found screen.
  assert.ok(page.includes('<script src="/handoff.js"></script>'));
  // The not-found copy matches the app's own screen.
  const app = read("src/pages/NotFound.tsx");
  assert.ok(app.includes("<h1>That page is not in the book</h1>"));
  assert.ok(app.includes("The link you followed does not point anywhere. Here is where most coaches were headed."));
  assert.ok(crawlNotFound().includes("The link you followed does not point anywhere. Here is where most coaches were headed."));
});

test("edge function: app screens answer 200, and tool screens get no crawler copy", async () => {
  for (const path of ["/build", "/build/abc", "/vault", "/account", "/team/abc", "/index.html"]) {
    const res = await serve(path);
    assert.equal(res.status, 200, path);
    if (path !== "/index.html") assert.ok((await res.text()).includes('<div id="root"></div>'), path);
  }
});

test("every public page has crawler copy, and every page with crawler copy is public", () => {
  assert.deepEqual(Object.keys(CRAWL_PAGES).sort(), Object.keys(PUBLIC_PAGES).sort());
});

test("crawler copy: one h1, a definition first, short sentences, two to five links onward, the site's links and contact", async () => {
  for (const path of Object.keys(PUBLIC_PAGES)) {
    const res = await serve(path);
    assert.equal(res.status, 200, path);
    const page = await res.text();
    const root = between(page, '<div id="root">', '</div>\n');
    assert.equal((root.match(/<h1>/g) ?? []).length, 1, `${path}: one h1`);
    assert.ok(root.includes(`<h1>${CRAWL_PAGES[path].h1.replace(/'/g, "&#39;")}</h1>`), `${path}: the page's own h1`);
    // The first sentence says what the page is ("X is …" / "X are …").
    assert.match(CRAWL_PAGES[path].lede[0], /^[\w ,.'’-]+? (is|are|has) /, `${path}: opens with a definition`);
    const main = between(root, '<main class="crawl-main">', "</main>");
    const text = main.replace(/<\/(p|li|h1|h2|h3)>/g, ". ").replace(/<[^>]*>/g, " ");
    const sentences = text.split(/[.!?](?:\s|$)/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length > 2);
    const average = sentences.reduce((n, s) => n + s.split(/\s+/).length, 0) / sentences.length;
    assert.ok(average < 20, `${path}: sentences average ${average.toFixed(1)} words`);
    const next = CRAWL_PAGES[path].next;
    assert.ok(next.length >= 2 && next.length <= 5, `${path}: ${next.length} links onward`);
    for (const l of next) assert.ok(l.text.split(/\s+/).length >= 2, `${path}: "${l.text}" says where it goes`);
    for (const href of ["/help", "/guides/", "/concepts", "/partners", "/tutorials", "/starters", "/about", "mailto:support@gridiron-vault.com"]) {
      assert.ok(root.includes(`href="${href}"`), `${path} links to ${href}`);
    }
    assert.ok(root.startsWith('<div class="crawl">'), `${path}: wrapped so the stylesheet can hide it`);
  }
});

test("crawler copy: each h1 is the React page's own heading", () => {
  const h1Of = (file: string) => words(between(read(file), "<h1", "</h1>").replace(/^[^>]*>/, ""));
  const sources: Record<string, string> = {
    "/": h1Of("src/pages/Landing.tsx"),
    "/pricing": h1Of("src/pages/Pricing.tsx"),
    "/concepts": h1Of("src/pages/Concepts.tsx"),
    "/help": h1Of("src/pages/Help.tsx"),
    "/about": h1Of("src/pages/About.tsx"),
  };
  for (const [path, want] of Object.entries(sources)) assert.equal(words(CRAWL_PAGES[path].h1), want, path);
  // Shell screens draw their title as the h1; the legal pages pass theirs to LegalPage.
  assert.ok(read("src/pages/Starters.tsx").includes(`title="${CRAWL_PAGES["/starters"].h1}"`));
  assert.ok(read("src/pages/Tutorials.tsx").includes(`<Shell title="${CRAWL_PAGES["/tutorials"].h1}">`));
  const legal = read("src/pages/Legal.tsx");
  assert.ok(legal.includes(`title="${CRAWL_PAGES["/privacy"].h1}"`));
  assert.ok(legal.includes(`title="${CRAWL_PAGES["/terms"].h1}"`));
});

test("crawler copy: the concepts, the free ones and the starter count come from the library's own data", () => {
  assert.deepEqual(CONCEPT_LINES.map(([name, why]) => [name, why]), CONCEPTS.map((c) => [c.name, c.why]));
  assert.equal(STARTER_COUNT, STARTERS.length);
  assert.equal(ELEVEN_STARTER_COUNT, STARTERS.filter((s) => starterGame(s) === "11").length);
  assert.equal(ELEVEN_FORMATION_COUNT, ELEVEN_FORMATIONS.length);
  const free = CONCEPTS.filter((c) => PUBLIC_CONCEPTS.includes(c.id)).map((c) => c.name);
  assert.ok(CRAWL_PAGES["/concepts"].lede.some((l) => l.includes(`${free.slice(0, -1).join(", ")} and ${free.at(-1)} against ${PUBLIC_LOOK}`)));
});

test("titles and descriptions: every public page's title is 30 to 60 characters and its description 110 to 160", () => {
  for (const path of Object.keys(PUBLIC_PAGES)) {
    const { title, description } = getPageMetadata(path);
    assert.ok(title.length >= 30 && title.length <= 60, `${path}: title is ${title.length} characters`);
    assert.ok(description.length >= 110 && description.length <= 160, `${path}: description is ${description.length} characters`);
  }
});

test("home page markup: the company names at least three of its own accounts and no person", () => {
  const graph = [...shell.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1])["@graph"] ?? []);
  const org = graph.find((b: { "@type": string }) => b["@type"] === "Organization");
  assert.ok(org.sameAs.length >= 3);
  assert.deepEqual([...org.sameAs].sort(), SOCIALS.map(([, url]) => url).sort());
  assert.equal(org.founder, undefined, "the site names the company, never the person who runs it");
  assert.ok(graph.some((b: { "@type": string }) => b["@type"] === "WebSite"));
});

test("sitemap: every address has a date and each guide's date is its own dateModified", () => {
  const entries = [...sitemap.matchAll(/<url><loc>https:\/\/gridiron-vault\.com([^<]*)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)];
  assert.equal(entries.length, (sitemap.match(/<url>/g) ?? []).length, "every entry has the one-line shape");
  for (const [, path, lastmod] of entries) {
    assert.match(lastmod ?? "", /^\d{4}-\d{2}-\d{2}$/, `${path} has a lastmod`);
    if (path.startsWith("/guides/")) {
      const file = read(`public${path}index.html`);
      const modified = file.match(/"dateModified":\s*"([^"]+)"/)?.[1];
      assert.equal(modified?.slice(0, 10), lastmod, `${path}: sitemap date is the page's dateModified`);
    }
  }
  assert.ok(!entries.some(([, path]) => path.startsWith("/guides/authors/")), "no author page is listed");
});

test("guides: each credits GridIronVault as its author, links /about from the byline, and keeps the site's footer", () => {
  const guides = [...sitemap.matchAll(/<loc>https:\/\/gridiron-vault\.com(\/guides\/[^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(guides.length >= 15);
  for (const path of guides) {
    const page = read(`public${path}index.html`);
    const authors = [...page.matchAll(/"author":\s*(\{[^}]*\})/g)].map((m) => JSON.parse(m[1]));
    assert.ok(authors.length >= 1, `${path}: author markup`);
    for (const author of authors) {
      assert.deepEqual(author, { "@type": "Organization", "@id": "https://gridiron-vault.com/#org", "name": "GridIronVault", "url": "https://gridiron-vault.com/about" }, `${path}: the author is the company`);
    }
    assert.ok(!/"@type":\s*"Person"/.test(page), `${path}: no Person in its markup`);
    assert.match(page, /<p class="g-byline">By <a href="\/about">GridIronVault<\/a> · Updated <time datetime="(\d{4}-\d{2}-\d{2})">/, `${path}: byline`);
    for (const href of ['href="/about"', 'href="mailto:support@gridiron-vault.com"', 'href="/help"', 'href="/partners"']) {
      assert.ok(page.includes(href), `${path}: footer has ${href}`);
    }
    const title = page.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
    assert.ok(title.length >= 30 && title.length <= 60, `${path}: title is ${title.length} characters`);
  }
});

/**
 * The owner's standing rule (2026-12-24): his name comes off every public listing and never goes back on, even when an
 * audit asks for a named author or founder. Every public file, the home page's markup, the crawler copy and the old author
 * page's address are held to it here.
 */
test("no public page names the person who runs the site, and the old author page's address goes to /about", async () => {
  const NAME = /\bWes\b|authors\/wes/i;
  const { readdirSync, statSync } = await import("node:fs");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(new URL(`../../${dir}`, import.meta.url))) {
      const path = `${dir}/${entry}`;
      if (statSync(new URL(`../../${path}`, import.meta.url)).isDirectory()) walk(path);
      else if (/\.(html|txt|xml|json|webmanifest|js|css)$/.test(entry)) files.push(path);
    }
  };
  walk("public");
  assert.ok(files.some((f) => f.startsWith("public/guides/")), "the walk reached the guides");
  for (const file of [...files, "index.html"]) {
    assert.ok(!NAME.test(read(file)), `${file} names him`);
  }
  for (const path of Object.keys(CRAWL_PAGES)) {
    const html = await (await serve(path)).text();
    assert.ok(!NAME.test(html), `${path}: the served page names him`);
  }
  const toml = read("netlify.toml");
  const rule = toml.indexOf('from = "/guides/authors/*"');
  assert.ok(rule > 0 && rule < toml.indexOf('from = "/*"'), "the author page's address is redirected before the catch-all");
  assert.match(toml.slice(rule, rule + 120), /to = "\/about"\s+status = 301/);
});
