/**
 * This tab's copy of the coach's sign-in, kept in memory. Identity keeps it in a cookie and in localStorage, and the
 * account only ever read the cookie: on 2026-12-27 a new coach's iPhone lost both five seconds after the email link
 * signed them in, so their first automatic saves were refused and the app signed them out. With this copy every /api
 * call also carries the sign-in itself (`Authorization`, read by netlify/security/bearer.ts), and `lib/auth.tsx`
 * can put the browser's copies back. A reload starts empty; signing out empties it.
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

/** The coach signed out (here or in another tab). */
export function dropSignIn() {
  held = null;
}

/** The token to send with an /api call, or "" when there is none or it has run out (the cookie decides then). */
export function accessToken(): string {
  const jwt = accessOf(held);
  return jwt && expiryOf(jwt) > Date.now() ? jwt : "";
}
