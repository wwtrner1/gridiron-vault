/**
 * The blog's pages as HTML, in the look of the guides (public/guides/guides.css): the same header, fonts, colors and
 * footer, so /blog reads as part of the same set. Pure functions of what HeyCatch sent; nothing here touches the
 * network. The article text HeyCatch writes is cleaned (sanitizeArticle) before it goes into a page, because it is
 * someone else's HTML.
 */
import sanitizeHtml from "sanitize-html";
import type { Article, Summary } from "./heycatch.ts";
import { SITE } from "./site.ts";

/** The site's own language: an article in another one marks its text with `lang`. */
const SITE_LANG = "en";
const RTL = new Set(["ar", "he", "fa", "ur"]);

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const canonicalOf = (slug: string) => `${SITE}/blog/${encodeURIComponent(slug)}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-14" as "Oct 14, 2026" (read off the text, so no time zone can move the day), or "" when it isn't a date. */
export function dateWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return "";
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

/** The date and read time under a title, or on an index row. */
function stamp(a: Summary): string {
  const when = dateWords(a.published);
  const parts = [when ? `<time datetime="${escapeHtml(a.published.slice(0, 10))}">${escapeHtml(when)}</time>` : "", a.readTime > 0 ? `${a.readTime} min read` : ""].filter(Boolean);
  return parts.join(" · ");
}

// ─── The article text ────────────────────────────────────────────────────────────────────────────────────────────

const HEADING_ID = /^[A-Za-z][A-Za-z0-9_:.-]{0,100}$/;

/**
 * Headings, paragraphs, lists, tables, links, blockquotes and the usual inline marks; the `id` on an h2 (the table of
 * contents links to it). Scripts, styles, frames, event attributes, images and javascript: links are dropped.
 */
export function sanitizeArticle(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["h2", "h3", "h4", "p", "ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "a", "strong", "em", "b", "i", "code", "pre", "br", "hr", "sup", "sub"],
    allowedAttributes: { a: ["href", "title"], h2: ["id"], th: ["colspan", "rowspan", "scope"], td: ["colspan", "rowspan"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe", "object", "embed"],
    transformTags: {
      // An id that couldn't be a heading's anchor is dropped; a good one is kept exactly as written.
      h2: (tagName, attribs) => {
        const kept: Record<string, string> = {};
        if (attribs.id && HEADING_ID.test(attribs.id)) kept.id = attribs.id;
        return { tagName, attribs: kept };
      },
    },
  });
}

const textOf = (html: string) => html.replace(/<[^>]*>/g, "").trim();

/** One link per h2 that has an id, in order, except the FAQ. Read from the cleaned HTML, so every link has its target. */
export function headingsOf(clean: string): { id: string; text: string }[] {
  const found: { id: string; text: string }[] = [];
  for (const m of clean.matchAll(/<h2\b[^>]*?\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/g)) {
    const text = textOf(m[2]);
    if (m[1] !== "faq" && text) found.push({ id: m[1], text });
  }
  return found;
}

function tocHtml(items: { id: string; text: string }[]): string {
  if (!items.length) return "";
  return `<nav class="g-toc" aria-label="Table of contents"><h2 class="g-toc-title">Table of contents</h2><ol>${items.map((h) => `<li><a href="#${h.id}">${h.text}</a></li>`).join("")}</ol></nav>`;
}

/** Where the list under "Key takeaways" ends, or null. Lists inside the list are counted so the right close tag is found. */
function takeawaysEnd(clean: string): number | null {
  const head = /<h2>\s*Key takeaways\s*<\/h2>\s*/i.exec(clean);
  if (!head) return null;
  const from = head.index + head[0].length;
  const open = /^<(ul|ol)\b[^>]*>/.exec(clean.slice(from));
  if (!open) return from;
  let depth = 0;
  for (const tag of clean.slice(from).matchAll(/<(\/?)(ul|ol)\b[^>]*>/g)) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) return from + tag.index! + tag[0].length;
  }
  return null;
}

/** The article's body with its table of contents put in: after the Key takeaways list, else above everything. */
export function articleBody(contentHtml: string): string {
  const clean = sanitizeArticle(contentHtml).replace(/<table>/g, '<div class="g-scroll" role="region" aria-label="Table: scrolls sideways on a small screen" tabindex="0"><table class="g-table">').replace(/<\/table>/g, "</table></div>");
  const toc = tocHtml(headingsOf(clean));
  const at = takeawaysEnd(clean);
  return at === null ? toc + clean : clean.slice(0, at) + toc + clean.slice(at);
}

/** The article's schema.org data as the text of a script tag: `<` is written \u003c so nothing in it can close the tag. */
export function jsonLdText(article: Article, canonical: string): string | null {
  if (!article.jsonLd) return null;
  const ld: Record<string, unknown> = { ...article.jsonLd };
  if (!ld.url) {
    ld.url = canonical;
    ld.mainEntityOfPage = canonical;
  }
  return JSON.stringify(ld).replace(/</g, "\\u003c");
}

// ─── Pages ───────────────────────────────────────────────────────────────────────────────────────────────────────

type Page = {
  title: string;
  description: string;
  canonical: string;
  type: "website" | "article";
  body: string;
  jsonLd?: string | null;
  /** Which header link is the page you are on. */
  here?: "blog";
  /** A page with nothing to read yet (no articles, a missing or unreachable article) asks search engines to pass it by. */
  hidden?: boolean;
};

const DEFAULT_DESCRIPTION = "Articles for flag football coaches from GridIronVault, the flag football playbook studio.";

function shell(p: Page): string {
  const title = escapeHtml(p.title);
  const description = escapeHtml(p.description || DEFAULT_DESCRIPTION);
  const canonical = escapeHtml(p.canonical);
  return `<!doctype html>
<html lang="${SITE_LANG}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<meta name="description" content="${description}" />
<link rel="canonical" href="${canonical}" />${p.hidden ? '\n<meta name="robots" content="noindex" />' : ""}
<meta name="theme-color" content="#0B1524" />
<meta property="og:type" content="${p.type}" />
<meta property="og:site_name" content="GridIronVault" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description}" />
<meta property="og:url" content="${canonical}" />
<meta property="og:image" content="${SITE}/social-card.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${description}" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
<link rel="preload" href="/fonts/barlow-400.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/fonts/saira-condensed-800.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/fonts/fonts.css" />
<link rel="stylesheet" href="/guides/guides.css" />${p.jsonLd ? `\n<script type="application/ld+json">${p.jsonLd}</script>` : ""}
</head>
<body>
<header class="g-top"><a class="g-brand" href="/"><img src="/brand/mark-80.png" alt="" width="28" height="28" />GridIronVault</a><nav aria-label="Main"><a href="/guides/">Guides</a><a href="/blog"${p.here === "blog" ? ' aria-current="page"' : ""}>Blog</a><a href="/starters">Starter plays</a><a class="g-btn" href="/">Open the playbook</a></nav></header>
${p.body}
<footer class="g-foot"><p>GridIronVault, the flag football playbook studio.</p><p><a href="/guides/">All guides</a> · <a href="/blog">Blog</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></p></footer>
</body>
</html>
`;
}

const CTA = `<aside class="g-cta"><h2>Draw your next play</h2><p>Sketch it in GridIronVault, check it against Cover 1, 2, 3 and man, and print it as a card or a wristband.</p><p><a class="g-btn" href="/build">Start drawing free</a> <a class="g-link" href="/starters">Browse the 56 starter plays</a></p></aside>`;

/** /blog: every article, newest first, each as its title, date and read time. `null` or none is the empty state. */
export function indexPage(articles: Summary[] | null): string {
  const list = articles ?? [];
  const rows = list
    .map((a) => `<li><a href="/blog/${encodeURIComponent(a.slug)}">${escapeHtml(a.title)}</a>${stamp(a) ? `<span class="g-meta">${stamp(a)}</span>` : ""}</li>`)
    .join("\n");
  return shell({
    title: "Blog | GridIronVault",
    description: DEFAULT_DESCRIPTION,
    canonical: `${SITE}/blog`,
    type: "website",
    here: "blog",
    hidden: list.length === 0,
    body: `<main class="g-main">
<p class="g-kicker">GridIronVault blog</p>
<h1>Blog</h1>
<p class="g-lede">Articles for flag football coaches.</p>
${list.length ? `<ul class="g-posts">\n${rows}\n</ul>` : `<p class="g-empty">No articles yet. Check back soon.</p>`}
</main>`,
  });
}

/** The first two letters of a language code such as "en", "pt-BR" or "ar". Anything else is not a code. */
function primary(language: string): string {
  return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(language) ? language.split("-")[0].toLowerCase() : "";
}

/** /blog/{slug}: the title as the only h1, the date and read time, then the article as HeyCatch wrote it. */
export function articlePage(article: Article): string {
  const canonical = canonicalOf(article.slug);
  const lang = primary(article.language);
  const marks = `${lang && lang !== SITE_LANG ? ` lang="${escapeHtml(article.language)}"` : ""}${RTL.has(lang) ? ' dir="rtl"' : ""}`;
  return shell({
    title: article.title,
    description: article.metaDescription,
    canonical,
    type: "article",
    jsonLd: jsonLdText(article, canonical),
    body: `<main class="g-main">
<p class="g-crumbs"><a href="/blog">Blog</a></p>
<article${marks}>
<h1>${escapeHtml(article.title)}</h1>
<p class="g-byline">${stamp(article)}</p>
<div class="g-prose">
${articleBody(article.contentHtml)}
</div>
</article>
${CTA}
</main>`,
  });
}

/** The words for an article that isn't there, or can't be reached for the moment. */
export function messagePage(kind: "missing" | "unavailable", canonicalPath: string): string {
  const missing = kind === "missing";
  return shell({
    title: missing ? "Article not found | GridIronVault" : "Article unavailable | GridIronVault",
    description: DEFAULT_DESCRIPTION,
    canonical: `${SITE}${canonicalPath}`,
    type: "website",
    here: "blog",
    hidden: true,
    body: `<main class="g-main">
<p class="g-kicker">GridIronVault blog</p>
<h1>${missing ? "That article is not in the book" : "That article isn't loading right now"}</h1>
<p class="g-lede">${missing ? "The link may be old or mistyped." : "Give it a minute and try again."}</p>
<p><a class="g-btn" href="/blog">See all articles</a> <a class="g-link" href="/">Back to the front page</a></p>
</main>`,
  });
}
