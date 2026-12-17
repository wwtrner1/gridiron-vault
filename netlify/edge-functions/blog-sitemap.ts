import type { Config, Context } from "@netlify/edge-functions";
import { listArticles } from "../blog/heycatch.ts";
import { spliceSitemap } from "../blog/sitemap.ts";

/**
 * /sitemap.xml is a static file; this lays the blog's articles under it (HeyCatch publishes without a deploy, so a
 * list written at build time would go stale). If the key is missing, the blog is empty or HeyCatch can't be reached,
 * the file goes out exactly as it is.
 */
export default async function blogSitemap(request: Request, context: Context) {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const response = await context.next();
  if (!response.ok || !response.headers.get("content-type")?.includes("xml")) return response;
  const sitemap = await response.text();
  let body = sitemap;
  try {
    const list = await listArticles({ key: Netlify.env.get("HEYCATCH_API_KEY")?.trim() });
    if (list.ok) body = spliceSitemap(sitemap, list.data.articles);
  } catch {
    // The static sitemap is still a good answer.
  }
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

export const config: Config = { path: "/sitemap.xml" };
