/**
 * The blog's reader for the HeyCatch API (https://api.heycatch.ai/v1). HeyCatch writes the articles; this site only
 * shows them, so nothing here is copied into the database or into files.
 *
 * It runs on the server only (the blog function and the sitemap's edge function) and takes the blog key as an
 * argument; the key comes from the HEYCATCH_API_KEY environment variable in Netlify and is never written into code,
 * a page, a log line or a response. The key goes out as the `key` query parameter and nothing else: no headers.
 * The visitor's address and browser are never passed on.
 *
 * Every failure comes back as a `reason`, never a throw, so a slow or broken API leaves the blog showing its empty
 * state (or the last good copy) instead of an error page.
 */

export const HEYCATCH_BASE = "https://api.heycatch.ai/v1";
/** The API's largest page. */
const PAGE = 50;
/** A safety stop of 5,000 articles; the real list is read to its `total`. */
const MAX_PAGES = 100;
/** How many list pages are asked for at once after the first one has said how many there are. */
const AT_ONCE = 4;
const TIMEOUT_MS = 8000;
/** What this server keeps an answer for. The CDN in front keeps the page about the same, so a new article shows within minutes. */
export const CACHE_MS = 60_000;
/** A 429 is waited out once if the wait is short; a longer one is not worth holding the page for. */
const RETRY_WAIT_MAX_MS = 3000;
const CACHE_ENTRIES = 300;
/** After HeyCatch can't be reached, the next requests don't each wait out the timeout: they get the same answer for a few seconds. */
const DOWN_MS = 10_000;

export type Summary = {
  id: string;
  slug: string;
  title: string;
  metaDescription: string;
  /** ISO date, e.g. 2026-10-14. */
  published: string;
  updated: string;
  publishedAt: string;
  updatedAt: string;
  /** Minutes. */
  readTime: number;
  language: string;
};

export type Article = Summary & {
  contentHtml: string;
  /** The article's schema.org data, or null when HeyCatch sent none. */
  jsonLd: Record<string, unknown> | null;
};

export type Failure = "missing_key" | "unauthorized" | "forbidden" | "not_found" | "rate_limited" | "unavailable";
export type Result<T> = { ok: true; data: T; stale?: boolean } | { ok: false; reason: Failure };

export type Source = {
  key: string | undefined;
  base?: string;
  fetch?: typeof fetch;
  /** Waits out a 429. Tests pass a stand-in. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const bad = (reason: Failure): Result<never> => ({ ok: false, reason });

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** One article's list fields, or null when the entry can't be linked to (no slug or no title). */
export function summaryOf(raw: unknown): Summary | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const slug = str(r.slug).trim();
  const title = str(r.title).trim();
  if (!slug || !title) return null;
  const minutes = Number(r.read_time);
  return {
    id: str(r.id),
    slug,
    title,
    metaDescription: str(r.meta_description).trim(),
    published: str(r.published) || str(r.published_at).slice(0, 10),
    updated: str(r.updated) || str(r.updated_at).slice(0, 10),
    publishedAt: str(r.published_at),
    updatedAt: str(r.updated_at),
    readTime: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0,
    language: str(r.language).trim().toLowerCase(),
  };
}

function articleOf(raw: unknown): Article | null {
  const summary = summaryOf(raw);
  if (!summary) return null;
  const r = raw as Record<string, unknown>;
  const ld = r.jsonLd;
  return {
    ...summary,
    contentHtml: str(r.content_html),
    jsonLd: ld && typeof ld === "object" && !Array.isArray(ld) && Object.keys(ld).length > 0 ? (ld as Record<string, unknown>) : null,
  };
}

/** The seconds in a Retry-After header, as milliseconds, or null when it isn't a plain number of seconds. */
function retryAfterMs(res: Response): number | null {
  const seconds = Number(res.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

/** One GET. Returns the parsed JSON body or why there isn't one. The URL (which holds the key) is never logged. */
async function ask(src: Source, path: string, params: Record<string, string | number>): Promise<Result<unknown>> {
  if (!src.key) return bad("missing_key");
  const url = new URL(`${src.base ?? HEYCATCH_BASE}${path}`);
  url.searchParams.set("key", src.key);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  const send = src.fetch ?? fetch;
  const sleep = src.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await send(url.toString(), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return bad("unavailable");
    }
    if (res.status === 429 && attempt === 0) {
      const wait = retryAfterMs(res);
      if (wait === null || wait > RETRY_WAIT_MAX_MS) return bad("rate_limited");
      await sleep(wait);
      continue;
    }
    if (res.status === 200) {
      try {
        return { ok: true, data: await res.json() };
      } catch {
        return bad("unavailable");
      }
    }
    if (res.status === 401) return bad("unauthorized");
    if (res.status === 403) return bad("forbidden");
    if (res.status === 404) return bad("not_found");
    if (res.status === 429) return bad("rate_limited");
    return bad("unavailable");
  }
  return bad("rate_limited");
}

const kept = new Map<string, { at: number; value: unknown }>();
const down = new Map<string, { at: number; reason: Failure }>();
const flying = new Map<string, Promise<Result<unknown>>>();

/** Forgets everything kept. The tests start each case clean. */
export function clearBlogCache() {
  kept.clear();
  down.clear();
  flying.clear();
}

/**
 * An answer kept for CACHE_MS, one request in the air at a time per answer. When HeyCatch can't be reached or is
 * rate-limiting, the last good answer goes on showing; a revoked key or a missing article is not covered up.
 */
async function remembered<T>(src: Source, id: string, load: () => Promise<Result<T>>): Promise<Result<T>> {
  const now = (src.now ?? Date.now)();
  const slot = `${src.base ?? HEYCATCH_BASE}|${src.key ?? ""}|${id}`;
  const hit = kept.get(slot);
  if (hit && now - hit.at < CACHE_MS) return { ok: true, data: hit.value as T };
  const out = down.get(slot);
  if (out && now - out.at < DOWN_MS) return hit ? { ok: true, data: hit.value as T, stale: true } : bad(out.reason);
  const pending = flying.get(slot);
  if (pending) return pending as Promise<Result<T>>;
  const run = (async (): Promise<Result<T>> => {
    const result = await load();
    if (result.ok) {
      down.delete(slot);
      kept.delete(slot);
      kept.set(slot, { at: now, value: result.data });
      for (const old of kept.keys()) {
        if (kept.size <= CACHE_ENTRIES) break;
        kept.delete(old);
      }
      return result;
    }
    if (result.reason === "unavailable" || result.reason === "rate_limited") {
      down.set(slot, { at: now, reason: result.reason });
      if (hit) return { ok: true, data: hit.value as T, stale: true };
    }
    return result;
  })().finally(() => flying.delete(slot));
  flying.set(slot, run);
  return run;
}

/** A fresh answer already held, or undefined. Lets the count come from the list when the list has just been read. */
function peek<T>(src: Source, id: string): T | undefined {
  const hit = kept.get(`${src.base ?? HEYCATCH_BASE}|${src.key ?? ""}|${id}`);
  return hit && (src.now ?? Date.now)() - hit.at < CACHE_MS ? (hit.value as T) : undefined;
}

const pageOf = (raw: unknown) => {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const articles = Array.isArray(body.articles) ? body.articles.map(summaryOf).filter((a): a is Summary => a !== null) : [];
  const total = Number(body.total);
  return { articles, total: Number.isFinite(total) && total >= 0 ? Math.floor(total) : articles.length };
};

/** Every published article, newest first: pages of 50 until `total` is reached. */
export function listArticles(src: Source): Promise<Result<{ articles: Summary[]; total: number }>> {
  return remembered(src, "list", async () => {
    const first = await ask(src, "/articles", { limit: PAGE, offset: 0 });
    if (!first.ok) return first;
    const head = pageOf(first.data);
    const pages: Summary[][] = [head.articles];
    const offsets: number[] = [];
    for (let offset = PAGE; offset < head.total && offsets.length < MAX_PAGES - 1; offset += PAGE) offsets.push(offset);
    for (let i = 0; i < offsets.length; i += AT_ONCE) {
      const batch = await Promise.all(offsets.slice(i, i + AT_ONCE).map((offset) => ask(src, "/articles", { limit: PAGE, offset })));
      for (const page of batch) {
        if (!page.ok) return page;
        pages.push(pageOf(page.data).articles);
      }
    }
    // An article published while the pages were being read can show on two of them.
    const seen = new Set<string>();
    const articles = pages.flat().filter((a) => !seen.has(a.slug) && seen.add(a.slug));
    return { ok: true, data: { articles, total: Math.max(head.total, articles.length) } };
  });
}

/** How many articles are published (one request for one article), for the navigation link. */
export function countArticles(src: Source): Promise<Result<number>> {
  const listed = peek<{ total: number }>(src, "list");
  if (listed) return Promise.resolve({ ok: true, data: listed.total });
  return remembered<number>(src, "count", async () => {
    const res = await ask(src, "/articles", { limit: 1, offset: 0 });
    return res.ok ? { ok: true, data: pageOf(res.data).total } : res;
  });
}

/** One article by slug. A slug HeyCatch doesn't know is `not_found`. */
export function getArticle(src: Source, slug: string): Promise<Result<Article>> {
  return remembered<Article>(src, `article:${slug}`, async () => {
    const res = await ask(src, `/articles/${encodeURIComponent(slug)}`, {});
    if (!res.ok) return res;
    const body = res.data && typeof res.data === "object" ? (res.data as Record<string, unknown>) : {};
    const article = articleOf(body.article);
    return article ? { ok: true, data: article } : bad("unavailable");
  });
}
