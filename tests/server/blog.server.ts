/**
 * The blog (netlify/functions/blog.ts over netlify/blog/): articles read live from the HeyCatch API on the server and
 * drawn in the guides' look, the sitemap edge function, and the key's handling. HeyCatch is faked at the fetch level, so
 * no key and no network are needed.
 *
 *   npm run test:server
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";

const KEY = "hck_test_0123456789abcdef";
process.env.HEYCATCH_API_KEY = KEY;

const { default: blog } = await import("../../netlify/functions/blog.ts");
const { default: blogSitemap } = await import("../../netlify/edge-functions/blog-sitemap.ts");
const { clearBlogCache, listArticles, getArticle, countArticles, summaryOf } = await import("../../netlify/blog/heycatch.ts");
const { articlePage, articleBody, indexPage, jsonLdText, sanitizeArticle } = await import("../../netlify/blog/render.ts");
const { spliceSitemap } = await import("../../netlify/blog/sitemap.ts");

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const SHELL = '<!doctype html><html><head><title>GridIronVault</title></head><body><div id="root"></div></body></html>';

type Raw = Record<string, unknown>;
type Call = { url: URL; init: RequestInit | undefined };

/** A list entry the way the API sends it. */
function entry(n: number, over: Raw = {}): Raw {
  return {
    id: `art_${n}`,
    slug: `post-${n}`,
    title: `Post number ${n}`,
    meta_description: `Meta text ${n} that must stay out of the page body`,
    published: "2026-12-01",
    updated: "2026-12-02",
    published_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-02T10:00:00Z",
    read_time: 4,
    language: "en",
    ...over,
  };
}

const BODY = [
  "<h2>Key takeaways</h2><ul><li>One</li><li>Two <ul><li>nested</li></ul></li></ul>",
  '<h2 id="first-step">First step</h2>',
  '<p>Text <script>alert(1)</script><a href="javascript:alert(2)" onclick="x()">bad link</a> and <a href="https://example.com/x" title="t">a good one</a>.</p>',
  '<iframe src="https://evil.example"></iframe><img src="x" onerror="alert(3)">',
  '<h2 id="second-step">Second &amp; more</h2>',
  "<table><thead><tr><th>Col</th></tr></thead><tbody><tr><td>cell</td></tr></tbody></table>",
  '<h2 id="faq">FAQ</h2><h3>A question?</h3><p>An answer.</p><style>p{color:red}</style>',
].join("");

function full(n: number, over: Raw = {}): Raw {
  return { ...entry(n, over), content_html: BODY, content_markdown: "# md", jsonLd: { "@context": "https://schema.org", "@type": "Article", headline: `Post number ${n}` } };
}

/** HeyCatch stand-in: `total` articles in pages the way the API cuts them, one article by slug, the key checked. */
function fakeApi(opts: { total?: number; status?: number; throws?: boolean; key?: string; detail?: (slug: string) => Raw | null } = {}) {
  const calls: Call[] = [];
  const total = opts.total ?? 3;
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname === "api.heycatch.ai") {
      calls.push({ url, init });
      if (opts.throws) throw new TypeError("network down");
      if (opts.status) return new Response("{}", { status: opts.status, headers: { "Retry-After": "60" } });
      if (url.searchParams.get("key") !== (opts.key ?? KEY)) return new Response("{}", { status: 401 });
      if (url.pathname === "/v1/articles") {
        const limit = Math.min(Number(url.searchParams.get("limit") ?? 50), 50);
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const articles = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => entry(offset + i + 1));
        return Response.json({ articles, total, limit, offset });
      }
      const slug = decodeURIComponent(url.pathname.replace("/v1/articles/", ""));
      const found = opts.detail ? opts.detail(slug) : /^post-\d+$/.test(slug) ? full(Number(slug.slice(5))) : null;
      return found ? Response.json({ article: found }) : new Response("{}", { status: 404 });
    }
    if (url.pathname === "/index.html") return new Response(SHELL, { headers: { "content-type": "text/html" } });
    throw new Error(`unexpected request to ${url.href}`);
  }) as typeof fetch;
  globalThis.fetch = fn;
  return { calls, heycatch: () => calls.filter((c) => c.url.pathname.startsWith("/v1/")) };
}

const get = (path: string, init?: RequestInit) => blog(new Request(`https://gridiron-vault.com${path}`, init));
const bodyOf = async (res: Response) => await res.text();

beforeEach(() => {
  process.env.HEYCATCH_API_KEY = KEY;
  clearBlogCache();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  delete (globalThis as { Netlify?: unknown }).Netlify;
});

describe("the index", () => {
  test("lists every article, reading the API in pages of 50, with the key as a query parameter and nothing else", async () => {
    const api = fakeApi({ total: 120 });
    const res = await get("/blog");
    assert.equal(res.status, 200);
    const html = await bodyOf(res);
    assert.equal((html.match(/<li><a href="\/blog\//g) ?? []).length, 120);
    assert.match(html, /<a href="\/blog\/post-1">Post number 1<\/a>/);
    assert.match(html, /<a href="\/blog\/post-120">Post number 120<\/a>/);
    const asked = api.heycatch().map((c) => `${c.url.searchParams.get("limit")}@${c.url.searchParams.get("offset")}`).sort();
    assert.deepEqual(asked, ["50@0", "50@100", "50@50"]);
    for (const c of api.heycatch()) {
      assert.equal(c.url.origin + c.url.pathname.replace(/\/articles.*/, ""), "https://api.heycatch.ai/v1");
      assert.equal(c.url.searchParams.get("key"), KEY);
      assert.equal(c.init?.headers, undefined, "the key travels only as the key parameter, no headers");
    }
  });

  test("shows each article's title, date and read time, and not its meta description", async () => {
    fakeApi({ total: 2 });
    const html = await bodyOf(await get("/blog"));
    assert.match(html, /<span class="g-meta"><time datetime="2026-12-01">[^<]*2026<\/time> · 4 min read<\/span>/);
    assert.ok(!html.includes("Meta text"), "meta_description is for search engines, not for the list");
    assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
    assert.match(html, /<title>Blog \| GridIronVault<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/gridiron-vault\.com\/blog" \/>/);
    assert.ok(!html.includes('content="noindex"'), "a blog with articles is indexable");
  });

  test("a page the CDN may keep for a minute, with the guides' look", async () => {
    fakeApi({ total: 1 });
    const res = await get("/blog");
    assert.match(res.headers.get("netlify-cdn-cache-control") ?? "", /s-maxage=60/);
    assert.equal(res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
    assert.match(res.headers.get("content-security-policy") ?? "", /script-src 'none'/);
    const html = await bodyOf(res);
    assert.match(html, /<link rel="stylesheet" href="\/guides\/guides\.css" \/>/);
    assert.match(html, /<header class="g-top">/);
    assert.match(html, /<footer class="g-foot">/);
  });

  test("a second visit inside the minute is served from memory, not from HeyCatch", async () => {
    const api = fakeApi({ total: 3 });
    await get("/blog");
    const first = api.heycatch().length;
    await get("/blog");
    await get("/blog/count.json");
    assert.equal(api.heycatch().length, first);
  });

  test("no articles yet: an empty state with no error, asked not to be indexed", async () => {
    fakeApi({ total: 0 });
    const res = await get("/blog");
    assert.equal(res.status, 200);
    const html = await bodyOf(res);
    assert.match(html, /No articles yet/);
    assert.match(html, /<meta name="robots" content="noindex" \/>/);
    assert.ok(!html.includes('<ul class="g-posts">'));
  });
});

describe("when HeyCatch isn't there", () => {
  const empty = async (res: Response) => {
    assert.equal(res.status, 200, "the page still answers");
    assert.match(await bodyOf(res), /No articles yet/);
    assert.equal(res.headers.get("cache-control"), "no-store", "an empty state is never kept by a CDN");
  };

  test("no key set", async () => {
    delete process.env.HEYCATCH_API_KEY;
    const api = fakeApi();
    await empty(await get("/blog"));
    assert.equal(api.heycatch().length, 0, "nothing is sent without a key");
    assert.deepEqual(await (await get("/blog/count.json")).json(), { total: 0 });
  });

  test("a wrong key (401)", async () => {
    fakeApi({ key: "another-key" });
    await empty(await get("/blog"));
  });

  test("a revoked key or deleted project (403)", async () => {
    fakeApi({ status: 403 });
    await empty(await get("/blog"));
    assert.deepEqual(await (await get("/blog/count.json")).json(), { total: 0 });
  });

  test("the API is down", async () => {
    fakeApi({ throws: true });
    await empty(await get("/blog"));
  });

  test("a server error (500) and a long rate limit (429, Retry-After 60)", async () => {
    fakeApi({ status: 500 });
    await empty(await get("/blog"));
    clearBlogCache();
    fakeApi({ status: 429 });
    await empty(await get("/blog"));
  });

  test("an article answers 503 with Retry-After, never a crash", async () => {
    fakeApi({ throws: true });
    const res = await get("/blog/post-1");
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("retry-after"), "60");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.match(await bodyOf(res), /isn't loading right now/);
  });

  test("the log says why once, and never carries the key or the address", async () => {
    const lines: string[] = [];
    console.warn = (...a: unknown[]) => void lines.push(a.join(" "));
    fakeApi({ status: 403 });
    await get("/blog");
    clearBlogCache();
    await get("/blog");
    assert.equal(lines.length, 1);
    assert.match(lines[0], /forbidden/);
    assert.ok(!lines[0].includes(KEY) && !lines[0].includes("heycatch.ai"));
  });

  test("the last good copy keeps showing through a short outage, a 403 is not covered up", async () => {
    const t0 = 1_000_000;
    const good = fakeApi({ total: 2 });
    const src = { key: KEY, now: () => t0 };
    const first = await listArticles(src);
    assert.ok(first.ok && first.data.articles.length === 2 && !first.stale);
    good.calls.length = 0;
    fakeApi({ throws: true });
    const later = await listArticles({ key: KEY, now: () => t0 + 120_000 });
    assert.ok(later.ok && later.stale && later.data.articles.length === 2);
    clearBlogCache();
    await listArticles(src);
    fakeApi({ status: 403 });
    const revoked = await listArticles({ key: KEY, now: () => t0 + 120_000 });
    assert.deepEqual(revoked, { ok: false, reason: "forbidden" });
  });
});

describe("rate limits", () => {
  test("a 429 with a short Retry-After is waited out once, then asked again", async () => {
    let n = 0;
    const waited: number[] = [];
    const send = (async () => {
      n++;
      return n === 1 ? new Response("{}", { status: 429, headers: { "Retry-After": "2" } }) : Response.json({ articles: [entry(1)], total: 1 });
    }) as typeof fetch;
    const res = await listArticles({ key: KEY, fetch: send, sleep: async (ms) => void waited.push(ms) });
    assert.ok(res.ok);
    assert.equal(n, 2);
    assert.deepEqual(waited, [2000]);
  });

  test("a second 429 gives up instead of looping", async () => {
    let n = 0;
    const send = (async () => (n++, new Response("{}", { status: 429, headers: { "Retry-After": "1" } }))) as typeof fetch;
    const res = await listArticles({ key: KEY, fetch: send, sleep: async () => {} });
    assert.deepEqual(res, { ok: false, reason: "rate_limited" });
    assert.equal(n, 2);
  });
});

describe("one article", () => {
  test("title is the only h1, then date and read time, the contents after the key takeaways, then the article as written", async () => {
    fakeApi({ total: 3 });
    const res = await get("/blog/post-1");
    assert.equal(res.status, 200);
    const html = await bodyOf(res);
    assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
    assert.match(html, /<h1>Post number 1<\/h1>\s*<p class="g-byline"><time datetime="2026-12-01">[^<]*<\/time> · 4 min read<\/p>/);
    const takeaways = html.indexOf("<h2>Key takeaways</h2>");
    const toc = html.indexOf('<nav class="g-toc"');
    const first = html.indexOf('<h2 id="first-step">');
    assert.ok(takeaways > 0 && toc > takeaways && first > toc, "the contents sit between the key takeaways list and the first section");
    assert.ok(html.indexOf("</ul>", html.indexOf("nested")) < toc, "after the whole takeaways list, nested lists included");
    assert.match(html, /<a href="#first-step">First step<\/a>/);
    assert.match(html, /<a href="#second-step">Second &amp; more<\/a>/);
    assert.ok(!html.includes('href="#faq"'), "the FAQ is not in the contents");
    assert.match(html, /<h2 id="faq">FAQ<\/h2>/);
    assert.match(html, /<div class="g-scroll" role="region"[^>]*tabindex="0"><table class="g-table">/);
  });

  test("the article HTML is cleaned: no script, frame, style, event handler or javascript: link", async () => {
    fakeApi({ total: 1 });
    const html = await bodyOf(await get("/blog/post-1"));
    const page = html.slice(html.indexOf("<body>"));
    const article = html.slice(html.indexOf('<div class="g-prose">'), html.indexOf("</article>"));
    assert.ok(!/<script/i.test(page), "no script in the body");
    assert.ok(!/<iframe|<style|<img|onerror|onclick|javascript:|alert\(/i.test(article));
    assert.match(article, /<a href="https:\/\/example\.com\/x" title="t">a good one<\/a>/);
    assert.match(article, /<a>bad link<\/a>/);
    // The one script in the page is the article's JSON-LD in the head.
    assert.equal((html.match(/<script/g) ?? []).length, 1);
    assert.match(html, /<script type="application\/ld\+json">/);
  });

  test("title and the head tags: canonical on our domain, article og tags, the meta description in tags and nowhere visible", async () => {
    fakeApi({ total: 1 });
    const html = await bodyOf(await get("/blog/post-1"));
    const head = html.slice(0, html.indexOf("</head>"));
    const rest = html.slice(html.indexOf("</head>"));
    assert.match(head, /<title>Post number 1<\/title>/);
    assert.match(head, /<link rel="canonical" href="https:\/\/gridiron-vault\.com\/blog\/post-1" \/>/);
    assert.match(head, /<meta name="description" content="Meta text 1 that must stay out of the page body" \/>/);
    assert.match(head, /<meta property="og:type" content="article" \/>/);
    assert.match(head, /<meta property="og:title" content="Post number 1" \/>/);
    assert.match(head, /<meta property="og:description" content="Meta text 1 that must stay out of the page body" \/>/);
    assert.match(head, /<meta name="twitter:description" content="Meta text 1 that must stay out of the page body" \/>/);
    assert.ok(!head.includes('content="noindex"'));
    assert.ok(!rest.includes("Meta text"), "meta_description is never shown to a reader");
  });

  test("the JSON-LD gets the page's url, and a < inside it can't close the script tag", () => {
    const a = { ...summaryOf(full(1))!, contentHtml: "", jsonLd: { "@type": "Article", headline: "x </script><b>y" } };
    const text = jsonLdText(a, "https://gridiron-vault.com/blog/post-1")!;
    assert.ok(!text.includes("<"));
    const parsed = JSON.parse(text);
    assert.equal(parsed.headline, "x </script><b>y");
    assert.equal(parsed.url, "https://gridiron-vault.com/blog/post-1");
    assert.equal(parsed.mainEntityOfPage, "https://gridiron-vault.com/blog/post-1");
    const own = jsonLdText({ ...a, jsonLd: { url: "https://example.com/own", mainEntityOfPage: "https://example.com/own" } }, "https://gridiron-vault.com/blog/post-1")!;
    assert.equal(JSON.parse(own).url, "https://example.com/own");
    assert.equal(jsonLdText({ ...a, jsonLd: null }, "https://gridiron-vault.com/blog/post-1"), null);
  });

  test("a different language is marked on the article, right-to-left ones get dir", () => {
    const base = { ...summaryOf(full(1))!, contentHtml: "<p>x</p>", jsonLd: null };
    assert.ok(!articlePage({ ...base, language: "en" }).includes('<article lang'));
    assert.match(articlePage({ ...base, language: "pt-BR" }), /<article lang="pt-BR">/);
    assert.match(articlePage({ ...base, language: "ar" }), /<article lang="ar" dir="rtl">/);
    assert.match(articlePage({ ...base, language: "he-IL" }), /<article lang="he-IL" dir="rtl">/);
    assert.ok(!articlePage({ ...base, language: "not a code" }).includes('<article lang'));
  });

  test("a heading id that couldn't be an anchor is dropped, a good one is kept as written", () => {
    const clean = sanitizeArticle('<h2 id="Good_one-1">A</h2><h2 id="bad id&quot;>">B</h2><h2>C</h2>');
    assert.match(clean, /<h2 id="Good_one-1">A<\/h2>/);
    assert.ok(!/id="bad/.test(clean));
    assert.equal(articleBody('<h2 id="a">A</h2><p>x</p>').includes('href="#a"'), true);
  });

  test("the cleaner keeps the allowed markup well formed and drops the rest, including inside dropped elements", () => {
    // Text and entities: decoded then written out again, so nothing can open a tag.
    assert.equal(sanitizeArticle("<p>Tom &amp; Jerry &lt;b&gt; &quot;q&quot;</p>"), "<p>Tom &amp; Jerry &lt;b&gt; \"q\"</p>");
    // Void tags, lists, tables and their attributes.
    assert.equal(sanitizeArticle("<p>a<br>b</p><hr>"), "<p>a<br />b</p><hr />");
    assert.equal(sanitizeArticle('<table><tr><th scope="col" colspan="2" onclick="x()">H</th><td rowspan="3" colspan="zz">c</td></tr></table>'), '<table><tr><th colspan="2" scope="col">H</th><td rowspan="3">c</td></tr></table>');
    // Elements that aren't listed lose their markup and keep their words; some are thrown away with their insides.
    assert.equal(sanitizeArticle("<div><span>kept</span><form><input name=x>form words</form></div>"), "kept" + "form words");
    assert.equal(sanitizeArticle("<p>a</p><script>alert(1)</script><style>p{}</style><svg><p>inside</p><a href='/x'>y</a></svg><iframe src='//e'>t</iframe><p>b</p>"), "<p>a</p><p>b</p>");
    assert.equal(sanitizeArticle("<p>a<noscript><p>hidden</p></noscript>b</p>"), "<p>ab</p>");
    // Comments, CDATA and processing instructions never come through, and broken markup closes itself.
    assert.equal(sanitizeArticle("<!-- c --><p>x<!--[if IE]><b>y</b><![endif]-->z"), "<p>xz</p>");
    assert.equal(sanitizeArticle("<ul><li>one<li>two</ul></p>stray"), "<ul><li>one</li><li>two</li></ul><p></p>stray");
    assert.equal(sanitizeArticle("<p>open <strong>never closed"), "<p>open <strong>never closed</strong></p>");
    assert.equal(sanitizeArticle(""), "");
  });

  test("links: http, https, mailto and addresses on this site stay; script, data and protocol-relative ones go", () => {
    const href = (h: string) => sanitizeArticle(`<a href="${h}">t</a>`);
    for (const ok of ["https://example.com/a?b=1&c=2", "http://example.com", "mailto:coach@example.com", "/blog/other", "#faq", "guides/page"]) assert.ok(href(ok).includes("href="), ok);
    assert.equal(href("https://example.com/a?b=1&c=2"), '<a href="https://example.com/a?b=1&amp;c=2">t</a>');
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "&#106;avascript:alert(1)", " \u0001javascript:alert(1)", "data:text/html;base64,AAAA", "vbscript:x", "//evil.example/x", "/\\evil.example", "\\\\evil.example"]) {
      assert.equal(href(bad), "<a>t</a>", `refused: ${JSON.stringify(bad)}`);
    }
    assert.equal(sanitizeArticle('<a href="https://x.example" title="a &quot;quoted&quot; <b>">t</a>'), '<a href="https://x.example" title="a &quot;quoted&quot; &lt;b&gt;">t</a>');
  });

  test("without a Key takeaways list the contents sit above the article", () => {
    const body = articleBody('<p>Intro</p><h2 id="a">A</h2><p>x</p>');
    assert.ok(body.startsWith('<nav class="g-toc"'));
  });

  test("an unknown slug is the site's own 404 and doesn't ask HeyCatch for it", async () => {
    const api = fakeApi({ total: 3 });
    const res = await get("/blog/no-such-post");
    assert.equal(res.status, 404);
    assert.match(await bodyOf(res), /<div id="root"><\/div>/);
    assert.ok(!api.heycatch().some((c) => c.url.pathname.includes("no-such-post")));
  });

  test("a slug the list doesn't have yet but HeyCatch does is shown (404 only when HeyCatch says so)", async () => {
    const api = fakeApi({ total: 1, detail: (slug) => (slug === "fresh" ? full(9, { slug: "fresh", title: "Fresh" }) : null) });
    // The list holds post-1 only, so "fresh" is answered 404 from it. With the list unreadable the article is asked for.
    assert.equal((await get("/blog/fresh")).status, 404);
    clearBlogCache();
    api.calls.length = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === "/v1/articles") return new Response("{}", { status: 500 });
      return fakeApiDetail(url, init);
    }) as typeof fetch;
    const res = await get("/blog/fresh");
    assert.equal(res.status, 200);
    assert.match(await bodyOf(res), /<h1>Fresh<\/h1>/);
  });

  test("a slug with spaces or accents is linked encoded and read back", async () => {
    const api = fakeApi({
      total: 1,
      detail: (slug) => (slug === "caf\u00e9 plays" ? full(1, { slug: "caf\u00e9 plays", title: "Caf\u00e9 plays" }) : null),
    });
    globalThis.fetch = ((orig) => (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === "/v1/articles") return Response.json({ articles: [entry(1, { slug: "caf\u00e9 plays", title: "Caf\u00e9 plays" })], total: 1 });
      return orig(input, init);
    }) as typeof fetch)(globalThis.fetch);
    const index = await bodyOf(await get("/blog"));
    assert.match(index, /href="\/blog\/caf%C3%A9%20plays"/);
    const res = await get("/blog/caf%C3%A9%20plays");
    assert.equal(res.status, 200);
    const html = await bodyOf(res);
    assert.match(html, /<link rel="canonical" href="https:\/\/gridiron-vault\.com\/blog\/caf%C3%A9%20plays" \/>/);
    assert.ok(api.heycatch().some((c) => c.url.pathname === "/v1/articles/caf%C3%A9%20plays"));
  });

  test("the key never appears in a page, a header or the JSON", async () => {
    fakeApi({ total: 2 });
    for (const path of ["/blog", "/blog/post-1", "/blog/count.json", "/blog/none"]) {
      const res = await get(path);
      const text = await bodyOf(res);
      const heads = [...res.headers].map(([k, v]) => `${k}: ${v}`).join("\n");
      assert.ok(!text.includes(KEY) && !heads.includes(KEY), path);
      assert.ok(!text.includes("api.heycatch.ai"), path);
    }
  });
});

describe("the other addresses", () => {
  test("/blog/count.json says how many articles there are, for the menu", async () => {
    fakeApi({ total: 7 });
    const res = await get("/blog/count.json");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /json/);
    assert.deepEqual(await res.json(), { total: 7 });
  });

  test("a trailing slash goes to the one address", async () => {
    fakeApi();
    const res = await get("/blog/");
    assert.equal(res.status, 301);
    assert.equal(res.headers.get("location"), "https://gridiron-vault.com/blog");
    const post = await get("/blog/post-1/?x=1");
    assert.equal(post.headers.get("location"), "https://gridiron-vault.com/blog/post-1?x=1");
  });

  test("only reading is allowed", async () => {
    fakeApi();
    const res = await get("/blog", { method: "POST", body: "x" });
    assert.equal(res.status, 405);
  });

  test("a deeper address is a 404", async () => {
    fakeApi();
    assert.equal((await get("/blog/a/b")).status, 404);
  });
});

describe("the client", () => {
  test("countArticles asks for one article and reads the total", async () => {
    const api = fakeApi({ total: 42 });
    const res = await countArticles({ key: KEY });
    assert.deepEqual(res, { ok: true, data: 42 });
    assert.equal(api.heycatch()[0].url.searchParams.get("limit"), "1");
  });

  test("entries without a slug or a title are left out, and a list that repeats a slug counts it once", async () => {
    const send = (async (input: string | URL | Request) => {
      const offset = new URL(String(input)).searchParams.get("offset");
      return Response.json({ articles: offset === "0" ? [entry(1), { title: "no slug" }, entry(2, { slug: "" }), entry(3)] : [entry(3), entry(4)], total: 60 });
    }) as typeof fetch;
    const res = await listArticles({ key: KEY, fetch: send });
    assert.ok(res.ok);
    assert.deepEqual(res.data.articles.map((a) => a.slug), ["post-1", "post-3", "post-4"]);
  });

  test("getArticle reports an unknown slug as not_found and a page with no slug as unavailable", async () => {
    fakeApi({ total: 1 });
    assert.deepEqual(await getArticle({ key: KEY }, "nope"), { ok: false, reason: "not_found" });
    const odd = (async () => Response.json({ article: { title: "no slug" } })) as typeof fetch;
    assert.deepEqual(await getArticle({ key: KEY, fetch: odd }, "x"), { ok: false, reason: "unavailable" });
    const broken = (async () => new Response("<html>", { status: 200 })) as typeof fetch;
    assert.deepEqual(await getArticle({ key: KEY, fetch: broken }, "y"), { ok: false, reason: "unavailable" });
  });

  test("indexPage escapes titles", () => {
    const html = indexPage([summaryOf(entry(1, { title: 'A <b>"bold"</b> & more' }))!]);
    assert.ok(!html.includes("<b>"));
    assert.match(html, /A &lt;b&gt;&quot;bold&quot;&lt;\/b&gt; &amp; more/);
  });
});

describe("the sitemap", () => {
  const STATIC = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://gridiron-vault.com/</loc></url>\n</urlset>\n';

  test("spliceSitemap adds /blog and every article with its updated date, once", () => {
    const articles = [summaryOf(entry(1))!, summaryOf(entry(2, { slug: "a b", updated: "", updated_at: "" }))!];
    const out = spliceSitemap(STATIC, articles);
    assert.match(out, /<loc>https:\/\/gridiron-vault\.com\/blog<\/loc>/);
    assert.match(out, /<url><loc>https:\/\/gridiron-vault\.com\/blog\/post-1<\/loc><lastmod>2026-12-02<\/lastmod><\/url>/);
    assert.match(out, /<loc>https:\/\/gridiron-vault\.com\/blog\/a%20b<\/loc><\/url>/);
    assert.ok(out.endsWith("</urlset>\n"));
    assert.equal(spliceSitemap(out, articles), out, "splicing again changes nothing");
  });

  test("with no articles the sitemap is untouched", () => {
    assert.equal(spliceSitemap(STATIC, []), STATIC);
  });

  const stub = (xml: string) => ({ next: async () => new Response(xml, { headers: { "content-type": "application/xml", "content-length": String(xml.length), etag: '"x"' } }) }) as never;
  const edge = (key: string | undefined) => {
    (globalThis as { Netlify?: unknown }).Netlify = { env: { get: (k: string) => (k === "HEYCATCH_API_KEY" ? key : undefined) } };
  };

  test("the edge function lays the articles under the static sitemap", async () => {
    fakeApi({ total: 3 });
    edge(KEY);
    const res = await blogSitemap(new Request("https://gridiron-vault.com/sitemap.xml"), stub(STATIC));
    assert.ok(res);
    const text = await res.text();
    assert.match(text, /\/blog\/post-3<\/loc>/);
    assert.match(text, /<loc>https:\/\/gridiron-vault\.com\/<\/loc>/);
    assert.equal(res.headers.get("content-length"), null);
  });

  test("with no key, an empty blog or an outage it passes the static file through", async () => {
    edge(undefined);
    fakeApi({ total: 3 });
    assert.equal(await (await blogSitemap(new Request("https://gridiron-vault.com/sitemap.xml"), stub(STATIC)))!.text(), STATIC);
    clearBlogCache();
    edge(KEY);
    fakeApi({ throws: true });
    assert.equal(await (await blogSitemap(new Request("https://gridiron-vault.com/sitemap.xml"), stub(STATIC)))!.text(), STATIC);
    clearBlogCache();
    fakeApi({ total: 0 });
    assert.equal(await (await blogSitemap(new Request("https://gridiron-vault.com/sitemap.xml"), stub(STATIC)))!.text(), STATIC);
  });
});

/** The detail answer of the plain fake, for a case that changes only the list. */
function fakeApiDetail(url: URL, _init?: RequestInit): Response {
  if (url.pathname === "/index.html") return new Response(SHELL, { headers: { "content-type": "text/html" } });
  const slug = decodeURIComponent(url.pathname.replace("/v1/articles/", ""));
  return slug === "fresh" ? Response.json({ article: full(9, { slug: "fresh", title: "Fresh" }) }) : new Response("{}", { status: 404 });
}
