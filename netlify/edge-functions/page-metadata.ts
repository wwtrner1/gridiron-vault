import type { Config, Context } from "@netlify/edge-functions";
import { isAppRoute } from "../../src/lib/appRoutes.ts";
import { crawlNotFound, crawlPage } from "../../src/lib/crawlPages.ts";
import { getPageMetadata } from "../../src/lib/pageMetadata.ts";
import { jsonLdScript, pageJsonLd } from "../../src/lib/structuredData.ts";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

/** Social crawlers receive route metadata even when they do not execute React. */
export default async function pageMetadata(request: Request, context: Context) {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const response = await context.next();
  if (!response.headers.get("content-type")?.includes("text/html")) return response;
  const html = await response.text();
  // Leave standalone HTML resources (forms, verification files, etc.) alone.
  if (!html.includes('<div id="root"></div>')) return new Response(html, response);
  const { pathname } = new URL(request.url);
  const page = getPageMetadata(pathname);
  const tags = [
    `<title>${escapeHtml(page.title)}</title>`,
    ...(page.indexable ? [`<link rel="canonical" href="${escapeHtml(page.url)}" />`] : []),
    ...Object.entries({ description: page.description, "twitter:card": "summary_large_image",
      "twitter:title": page.title, "twitter:description": page.description,
      ...(!page.indexable ? { robots: "noindex" } : {}),
    }).map(([name, content]) => `<meta name="${name}" content="${escapeHtml(content)}" />`),
    ...Object.entries({ "og:title": page.title, "og:description": page.description,
      "og:url": page.url, "og:type": page.type,
    }).map(([property, content]) => `<meta property="${property}" content="${escapeHtml(content)}" />`),
    // Markup for this page alone (the FAQ under the plans on /pricing); index.html carries what every page shares.
    ...(page.indexable ? pageJsonLd(pathname).map(jsonLdScript) : []),
  ].join("\n    ");
  const updated = html.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, (head) => head
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, "")
    .replace(/<meta\b[^>]*>/gi, (tag) => /(?:name|property)\s*=\s*["'](?:description|robots|og:(?:title|description|url|type)|twitter:(?:card|title|description))["']/i.test(tag) ? "" : tag)
    .replace(/<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/gi, "")
    .replace(/<\/head>/i, () => `${tags}\n  </head>`));
  // The body for crawlers that don't run the app: a public page's own words and links (src/lib/crawlPages.ts), or
  // "not in the book" for an address the app has no screen for, which is then a real 404 instead of the shell's 200.
  const known = isAppRoute(pathname);
  const body = known ? crawlPage(pathname) : crawlNotFound();
  const withBody = body ? updated.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`) : updated;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  return known
    ? new Response(withBody, { status: response.status, statusText: response.statusText, headers })
    : new Response(withBody, { status: 404, statusText: "Not Found", headers });
}

export const config: Config = {
  path: "/*",
  // Static files never carry the app shell, so they skip the edge (a round trip saved on every
  // image, clip and guide). The guides write their own tags.
  excludedPath: [
    "/.netlify/*", "/api/*", "/assets/*", "/fonts/*", "/pdfjs/*", "/brand/*", "/clips/*",
    "/guides/*", "/blog", "/blog/*", "/email/*", "/sw.js", "/handoff.js", "/manifest.webmanifest",
    "/*.png", "/*.webp", "/*.jpg",
    // The real text files by name, never "/*.txt" or "/*.xml": a text file that isn't there has to reach this
    // function to be answered 404 instead of the app shell with a 200.
    "/robots.txt", "/llms.txt", "/sitemap.xml", "/e1b9bcea990b845862720483b9523a7b.txt",
  ],
};
