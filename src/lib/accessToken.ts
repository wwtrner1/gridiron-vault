/**
 * This tab's copy of the coach's sign-in, kept in memory. Identity keeps it in a cookie and in localStorage, and the
 * account only ever read the cookie: on 2026-12-27 a new coach's iPhone lost both five seconds after the email link
 * signed them in, so their first automatic saves were refused and the app signed them out. With this copy every /api
 * call also carries the sign-in itself (`Authorization`, read by netlify/security/bearer.ts), and `lib/auth.tsx`
 * can put the browser's copies back. A reload starts empty; signing out empties it.
 *
 * A sign-in lasts an hour and Identity renews it on a timer, which stands still while a laptop sleeps or a tab is put
 * away. On 2026-12-31 a coach came back to an open tab, the hour ran out before the late timer rang, and Stripe's
 * checkout and 15 wristband saves were refused. So a call that finds the sign-in run out renews it first (`renewSignIn`).
 *
 * No imports on purpose: `lib/api.ts` is in the API function's bundle too.
 */
export const SAVED_SIGN_IN = "gotrue.user";

let held: string | null = null;

type Saved = { token?: { access_token?: string } };

const accessOf = (raw: string | null): string => {
  try {
    return (JSON.parse(raw ?? "null") as Saved | null)?.token?.access_token ?? "";
  } catch {
    return "";
  }
};

const expiryOf = (jwt: string): number => {
  try {
    return JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000 || 0;
  } catch {
    return 0;
  }
};

/** Copies what Identity saved in this browser; a missing or unreadable copy never replaces a good one. */
export function holdSignIn() {
  try {
    const raw = localStorage.getItem(SAVED_SIGN_IN);
    if (accessOf(raw)) held = raw;
  } catch {
    /* storage blocked: keep what this tab holds */
  }
}

/**
 * Puts Identity's saved copy back when the browser lost it and this tab's is still good. A copy that has run out stays
 * out: Identity also clears it when a refresh is refused, and that really is a sign-out.
 */
export function putSignInBack() {
  if (!held || !accessToken()) return;
  try {
    if (!localStorage.getItem(SAVED_SIGN_IN)) localStorage.setItem(SAVED_SIGN_IN, held);
  } catch {
    /* storage blocked: the token below still goes with every call */
  }
}

/** Less than this left and a call renews first. Identity itself renews inside its last minute, so this stays below that. */
const NEARLY_OUT_MS = 30_000;
/** A call never waits longer than this for a renewal; it then goes out as it is. */
const RENEW_WAIT_MS = 8_000;

let renewer: (() => Promise<void>) | null = null;
let renewing: Promise<void> | null = null;

/** `lib/auth.tsx` says how a sign-in is renewed (it owns Identity); returns the undo. */
export function setRenewer(fn: () => Promise<void>) {
  renewer = fn;
  return () => {
    if (renewer === fn) renewer = null;
  };
}

const nearlyOut = () => expiryOf(accessOf(held)) - Date.now() < NEARLY_OUT_MS;

/** Before an /api call: when this tab's sign-in has run out, renew it once for every call that is waiting. */
export async function renewSignIn() {
  if (!held || !renewer || !nearlyOut()) return;
  holdSignIn(); // another tab may have renewed it already, and a second renewal would be refused
  if (!nearlyOut()) return;
  if (navigator.onLine === false) return; // Identity drops the saved sign-in when a renewal fails, so not without signal
  renewing ??= renewer()
    .catch(() => undefined)
    .finally(() => (renewing = null));
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([renewing, new Promise<void>((done) => (timer = setTimeout(done, RENEW_WAIT_MS)))]);
  clearTimeout(timer);
}

/** The coach signed out (here or in another tab). */
export function dropSignIn() {
  held = null;
}

/** The token to send with an /api call, or "" when there is none or it has run out (the cookie decides then). */
export function accessToken(): string {
  const jwt = accessOf(held);
  return jwt && expiryOf(jwt) > Date.now() ? jwt : "";
}
