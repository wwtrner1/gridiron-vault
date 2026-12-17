import { useEffect, useState } from "react";

/**
 * The blog's nav and footer links show only once the blog has an article (HeyCatch holds them; the site keeps no copy).
 * `GET /blog/count.json` is answered by netlify/functions/blog.ts, which says `{ total }` and never fails the page:
 * an outage, a missing key or an address with no function behind it (a local preview) all read as "no blog yet".
 * One ask per page load, shared by the nav and the footer.
 */
let asked: Promise<boolean> | null = null;

export function blogHasArticles(): Promise<boolean> {
  if (!asked) {
    asked = fetch("/blog/count.json", { headers: { accept: "application/json" } })
      .then((res) => (res.ok && /json/i.test(res.headers.get("content-type") || "") ? res.json() : null))
      .then((data) => Number(data?.total) > 0)
      .catch(() => false);
  }
  return asked;
}

/** True once the blog is known to have at least one article. */
export function useBlogLink(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let live = true;
    blogHasArticles().then((yes) => {
      if (live) setShown(yes);
    });
    return () => {
      live = false;
    };
  }, []);
  return shown;
}
