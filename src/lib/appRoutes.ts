/**
 * Every address the app answers, the same list as the `<Route path>`s in App.tsx (tests/server/crawl-pages.server.ts
 * holds the two together). The page-metadata edge function answers any other address with a real 404 instead of the
 * app shell's 200, so search engines stop reading "not in the book" pages as pages. The app still draws its own
 * NotFound screen, because the body is the same shell either way.
 *
 * Pure and import-free on purpose: the edge function (Deno) loads it.
 */
export const APP_ROUTES = [
  "/",
  "/build",
  "/build/:id",
  "/vault",
  "/playbooks",
  "/grid",
  "/grid/:id",
  "/starters",
  "/pricing",
  "/concepts",
  "/account",
  "/signin",
  "/help",
  "/about",
  "/privacy",
  "/terms",
  "/wristbands",
  "/language",
  "/upload",
  "/assignments",
  "/team/:token",
  "/join/:token",
  "/practice",
  "/library",
  "/drills",
  "/coverage",
  "/admin",
  "/tools",
  "/front-office",
  "/roster",
  "/roster/text",
  "/tutorials",
  "/game",
  "/game/:id",
  "/login",
] as const;

/** Addresses Netlify serves the shell at that are the front page by another name. */
const SAME_AS_HOME = new Set(["/index.html"]);

/**
 * Whether the app has a screen at this address. Like React Router: letters in any case, a trailing slash, and a
 * `:param` stands for exactly one segment.
 */
export function isAppRoute(pathname: string): boolean {
  const path = (pathname.replace(/\/+$/, "") || "/").toLowerCase();
  if (SAME_AS_HOME.has(path)) return true;
  const parts = path.split("/").filter(Boolean);
  return APP_ROUTES.some((route) => {
    const want = route.split("/").filter(Boolean);
    return want.length === parts.length && want.every((seg, i) => seg.startsWith(":") || seg === parts[i]);
  });
}
