import type { HeyCatchCapturedEvent } from "@heycatch/sdk";

/**
 * HeyCatch product analytics. The SDK is started once, from `main.tsx` through `lib/heycatch.ts`; this file is what it is told to
 * leave out before anything is sent (see "What we collect" on the Privacy page).
 *
 * 1. Nothing after a `#` goes out. Emailed sign-in links, a password reset and an old-address hand-off
 *    put their codes or a packed copy of the coach's plays there (`#recovery_token=`, `#carry=`).
 * 2. A player link or a family sign-up link (`/team/<code>`, `/join/<code>`) goes out as `/team/:token`:
 *    the code in it is what lets someone open that team's plays.
 * 3. On the screens that list people (rosters, Front Office, Assignments, a player's team page, a family
 *    sign-up, Your account, the owner console) no click is recorded, because a click carries the
 *    clicked element's text and attributes and those screens put players' and families' names on
 *    buttons and links. Page views still count.
 */
const PEOPLE_SCREENS = /^\/(roster|front-office|assignments|team|join|account|admin)(\/|$)/;

/** Link codes in a path. */
const LINK_CODE = /(\/(?:team|join)\/)[^/?#\s"']+/g;

const plain = (v: object) => Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype;

function tidy(s: string): string {
  const path = s.includes("/team/") || s.includes("/join/") ? s.replace(LINK_CODE, "$1:token") : s;
  return /^https?:\/\//.test(path) ? path.replace(/#.*$/, "") : path;
}

function clean(v: unknown, depth = 0): unknown {
  if (typeof v === "string") return tidy(v);
  if (!v || typeof v !== "object" || depth > 6 || !plain(v)) return v;
  if (Array.isArray(v)) return v.map((x) => clean(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, depth + 1)]));
}

/** What to send for one event, given the screen it was recorded on; null keeps it back. */
export function scrubFor(event: HeyCatchCapturedEvent | null, pathname: string): HeyCatchCapturedEvent | null {
  if (!event) return null;
  const props = event.properties ?? {};
  const aboutAClick = "$elements" in props || "$elements_chain" in props || "$el_text" in props;
  if (aboutAClick && PEOPLE_SCREENS.test(pathname)) return null;
  return clean(event) as HeyCatchCapturedEvent;
}

/** The SDK's `beforeSend`: the same, for the screen the coach is on now. */
export const scrubEvent = (event: HeyCatchCapturedEvent | null) => scrubFor(event, window.location.pathname);
