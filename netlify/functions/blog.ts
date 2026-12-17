import type { Config } from "@netlify/functions";
import { countArticles, getArticle, listArticles, type Failure, type Source } from "../blog/heycatch.ts";
import { articlePage, indexPage, messagePage } from "../blog/render.ts";

/**
 * The blog: /blog (every article), /blog/{slug} (one article) and /blog/count.json (how many, so the site's menu can
 * hide its Blog link while there are none). HeyCatch writes the articles and this reads them live on the server, so
 * search engines get the text and a new article shows within minutes with no deploy (netlify/blog/).
 *
 * The blog key is read from HEYCATCH_API_KEY in Netlify's environment and goes only to api.heycatch.ai. With it
 * missing, wrong or revoked, or the API down, /blog says "No articles yet" and an article answers 503; nothing
 * throws and the rest of the site is untouched.
 */

/** A function's answers don't pick up the headers in netlify.toml, so the ones that matter are set here. The strict
 *  policy is for this one: no script at all, since an article's HTML comes from outside. */
const SECURITY: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": "default-src 'self'; script-src 'none'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
};
/** Browsers always ask again; Netlify's CDN keeps a page for a minute and may show it two more while it fetches a new one. */
const FRESH = { "Cache-Control": "public, max-age=0, must-revalidate", "Netlify-CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" };
const NEVER = { "Cache-Control": "no-store" };

const html = (status: number, body: string, headers: Record<string, string>) =>
  new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...SECURITY, ...headers } });

/** Said once each time the reason changes, so a broken key shows in the function log without a line per visitor. */
let lastSaid = "";
function say(reason: Failure | "ok") {
  if (reason === lastSaid) return;
  lastSaid = reason;
  if (reason !== "ok") console.warn(`[blog] HeyCatch articles are not showing: ${reason}`);
}

async function indexRoute(src: Source) {
  const list = await listArticles(src);
  if (!list.ok) {
    say(list.reason);
    return html(200, indexPage(null), NEVER);
  }
  say("ok");
  return html(200, indexPage(list.data.articles), list.stale ? NEVER : FRESH);
}

async function countRoute(src: Source) {
  const count = await countArticles(src);
  const body = JSON.stringify({ total: count.ok ? count.data : 0 });
  const headers = count.ok
    ? { "Cache-Control": "public, max-age=60", "Netlify-CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" }
    : NEVER;
  return new Response(body, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...headers } });
}

/**
 * The site's own 404 page: the app's shell with a 404 status, which draws "That page is not in the book". If the shell
 * can't be fetched, the blog's own not-found page answers instead.
 */
async function notFound(req: Request, path: string) {
  try {
    const shell = await fetch(new URL("/index.html", req.url), { signal: AbortSignal.timeout(3000) });
    const body = shell.ok ? await shell.text() : "";
    if (body.includes('<div id="root"></div>')) {
      const headers: Record<string, string> = { "Content-Type": "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff", ...FRESH };
      const policy = shell.headers.get("content-security-policy");
      if (policy) headers["Content-Security-Policy"] = policy;
      return new Response(body, { status: 404, headers });
    }
  } catch {
    // Fall through to the blog's own page.
  }
  return html(404, messagePage("missing", path), FRESH);
}

async function articleRoute(req: Request, src: Source, slug: string) {
  const path = `/blog/${encodeURIComponent(slug)}`;
  // A slug the list doesn't have is answered from the list we already hold, so a scan of made-up addresses never
  // reaches HeyCatch one by one. If the list can't be read, the article itself is asked for.
  const list = await listArticles(src);
  if (list.ok && !list.data.articles.some((a) => a.slug === slug)) return notFound(req, path);
  const found = await getArticle(src, slug);
  if (found.ok) {
    say("ok");
    return html(200, articlePage(found.data), found.stale ? NEVER : FRESH);
  }
  if (found.reason === "not_found") return notFound(req, path);
  say(found.reason);
  return html(503, messagePage("unavailable", path), { ...NEVER, "Retry-After": "60" });
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  const url = new URL(req.url);
  const src: Source = { key: process.env.HEYCATCH_API_KEY?.trim() };
  // /blog/ and /blog/{slug}/ are the same pages as without the slash; one address each, the one the sitemap names.
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) return Response.redirect(new URL(url.pathname.replace(/\/+$/, "") + url.search, url), 301);
  if (url.pathname === "/blog") return indexRoute(src);
  if (url.pathname === "/blog/count.json") return countRoute(src);
  const named = /^\/blog\/([^/]+)$/.exec(url.pathname);
  if (named) {
    let slug = "";
    try {
      slug = decodeURIComponent(named[1]);
    } catch {
      // A broken escape is not a slug.
    }
    if (slug && slug.length <= 200) return articleRoute(req, src, slug);
  }
  return notFound(req, url.pathname);
};

export const config: Config = { path: ["/blog", "/blog/*"] };
