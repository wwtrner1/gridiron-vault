/**
 * The blog's part of /sitemap.xml. The sitemap itself is a static file (public/sitemap.xml); an edge function
 * (netlify/edge-functions/blog-sitemap.ts) lays /blog and every article under it on each request, so a new article is
 * in the sitemap within minutes with no deploy. /blog is listed only once there is an article, because the page says
 * "No articles yet" (and asks search engines to pass it by) until then. Pure text work, shared with the tests.
 */
import type { Summary } from "./heycatch.ts";
import { SITE } from "./site.ts";

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

/** `<url>` entries for /blog (once there are articles) and every article, when the sitemap doesn't already have them. */
export function spliceSitemap(sitemap: string, articles: Summary[]): string {
  const close = sitemap.lastIndexOf("</urlset>");
  if (close === -1) return sitemap;
  const listed = (loc: string) => sitemap.includes(`<loc>${xml(loc)}</loc>`);
  const entries: string[] = [];
  if (articles.length && !listed(`${SITE}/blog`)) entries.push(`  <url><loc>${SITE}/blog</loc></url>`);
  for (const a of articles) {
    const loc = `${SITE}/blog/${encodeURIComponent(a.slug)}`;
    if (listed(loc)) continue;
    const updated = /^\d{4}-\d{2}-\d{2}/.test(a.updated) ? a.updated.slice(0, 10) : "";
    entries.push(`  <url><loc>${xml(loc)}</loc>${updated ? `<lastmod>${updated}</lastmod>` : ""}</url>`);
  }
  if (!entries.length) return sitemap;
  return `${sitemap.slice(0, close)}${entries.join("\n")}\n${sitemap.slice(close)}`;
}
