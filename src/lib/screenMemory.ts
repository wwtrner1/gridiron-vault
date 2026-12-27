import { useEffect, useState, useSyncExternalStore } from "react";
import type { Dispatch, SetStateAction } from "react";

/**
 * Screen memory (Wes, 2026-12-05: "keep our pages clean and easy to navigate back and
 * forth while keeping any previous tabs or page memory open").
 *
 * While a coach moves around the app, each tool screen is remembered like a tab: the
 * address it was left on (`/playbooks?book=…`, `/front-office?tab=roster`), how far it
 * was scrolled, and the searches and filters typed on the busiest screens. The Recent
 * screens bar (`components/RecentScreens.tsx`) and the Designer's Go to menu bring a
 * screen back exactly as it was left.
 *
 * This is where a coach has been, not a setting, so it lives with the visit
 * (`sessionStorage`, this tab) and not on the account: it survives a reload and a phone
 * browser discarding the tab, and a fresh visit starts clean.
 */

export type Screen = { key: string; path: string; at: number };

const LIST_KEY = "grid1ronvault.screens.v1";
const STATE_KEY = "grid1ronvault.screenstate.v1";
/** Screens kept at once; the one visited longest ago goes first. */
export const MAX_SCREENS = 6;

/** The screens that are remembered, by their address, with the name a chip shows. */
export const SCREEN_NAMES: Record<string, string> = {
  "/build": "Designer",
  "/vault": "Vault",
  "/playbooks": "Playbooks",
  "/grid": "Call Sheet",
  "/starters": "Starter plays",
  "/wristbands": "Wristbands",
  "/language": "Playbook language",
  "/upload": "Upload plays",
  "/assignments": "Assignments",
  "/practice": "Practice",
  "/library": "Coaching videos",
  "/drills": "Drill Vault",
  "/coverage": "Coverage report",
  "/tools": "More tools",
  "/front-office": "Front Office",
  "/roster": "My team",
  "/roster/text": "Text the team",
};

/** Which remembered screen an address belongs to, or null for the home page, sign-in, account, help and player links. */
export function screenKey(pathname: string): string | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/build" || p.startsWith("/build/")) return "/build";
  return p in SCREEN_NAMES ? p : null;
}

/** The address kept for a screen: its own parts, without a guided tour riding on it. */
export function keptPath(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  params.delete("tour");
  const rest = params.toString();
  return pathname + (rest ? `?${rest}` : "");
}

const store = (): Storage | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/** A fresh visit (a typed address or a link) starts clean; a reload or the Back button keeps the memory. */
function freshVisit(): boolean {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return !nav || nav.type === "navigate";
  } catch {
    return true;
  }
}

if (typeof window !== "undefined" && freshVisit()) {
  try {
    store()?.removeItem(LIST_KEY);
    store()?.removeItem(STATE_KEY);
  } catch {
    // Storage is refused (a private window): memory then lasts as long as the page does.
  }
}

const isScreen = (s: unknown): s is Screen => {
  const r = s as Screen;
  return Boolean(r) && typeof r.key === "string" && r.key in SCREEN_NAMES && typeof r.path === "string" && r.path.startsWith("/") && typeof r.at === "number";
};

function readList(): Screen[] {
  try {
    const raw = JSON.parse(store()?.getItem(LIST_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter(isScreen).slice(0, MAX_SCREENS) : [];
  } catch {
    return [];
  }
}

let screens: Screen[] = typeof window === "undefined" ? [] : readList();
const listeners = new Set<() => void>();

function commit(next: Screen[]) {
  screens = next;
  try {
    store()?.setItem(LIST_KEY, JSON.stringify(next));
  } catch {
    // Kept in memory only.
  }
  listeners.forEach((l) => l());
}

export const recentScreens = {
  get: () => screens,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export const useRecentScreens = () => useSyncExternalStore(recentScreens.subscribe, recentScreens.get, recentScreens.get);

/**
 * The coach is on this address now. A screen already remembered keeps its place in the bar
 * (the chips don't shuffle as you move) and takes the new address; a new one joins the end,
 * and past `MAX_SCREENS` the one visited longest ago drops off.
 */
export function noteScreen(pathname: string, search: string) {
  const key = screenKey(pathname);
  if (!key) return;
  const path = keptPath(pathname, search);
  const at = Date.now();
  const has = screens.find((s) => s.key === key);
  if (has) {
    if (has.path !== path) commit(screens.map((s) => (s.key === key ? { ...s, path, at } : s)));
    else if (at - has.at > 5000) commit(screens.map((s) => (s.key === key ? { ...s, at } : s)));
    return;
  }
  let next = [...screens, { key, path, at }];
  if (next.length > MAX_SCREENS) {
    const oldest = next.filter((s) => s.key !== key).sort((a, b) => a.at - b.at)[0];
    next = next.filter((s) => s !== oldest);
  }
  commit(next);
}

/** Take a screen out of the bar (and the memory of how it was left). */
export function forgetScreen(key: string) {
  scrolls.delete(key);
  commit(screens.filter((s) => s.key !== key));
  const all = readStates();
  const prefix = `${key}:`;
  let changed = false;
  for (const id of Object.keys(all)) {
    if (!id.startsWith(prefix)) continue;
    delete all[id];
    changed = true;
  }
  if (changed) writeStates(all);
}

// --- Scroll ---

const scrolls = new Map<string, number>();
/** Screens the coach asked to come back to (a chip or the Go to menu): they return scrolled where they were left. */
const wanted = new Set<string>();

export const rememberScroll = (key: string, y: number) => void scrolls.set(key, Math.max(0, Math.round(y)));
export const savedScroll = (key: string) => scrolls.get(key) ?? 0;
export const wantMemory = (key: string) => void wanted.add(key);
export const takeMemory = (key: string) => wanted.delete(key);

/**
 * Scroll to `y` once the screen is tall enough to get there (a lazy screen draws a moment
 * after the address changes), giving up after about two seconds or the moment the coach
 * scrolls or types themselves. Returns a function that stops it.
 */
export function scrollWhenReady(y: number): () => void {
  let stopped = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(e, stop);
  };
  const step = () => {
    if (stopped) return;
    window.scrollTo(0, y);
    if (y === 0 || Math.abs(window.scrollY - y) <= 2 || ++tries > 40) return stop();
    timer = setTimeout(step, 50);
  };
  for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(e, stop, { passive: true, once: true });
  step();
  return stop;
}

// --- Searches, filters and tabs ---

type States = Record<string, unknown>;

function readStates(): States {
  try {
    const raw = JSON.parse(store()?.getItem(STATE_KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as States) : {};
  } catch {
    return {};
  }
}

function writeStates(all: States) {
  try {
    store()?.setItem(STATE_KEY, JSON.stringify(all));
  } catch {
    // Kept for this page only.
  }
}

const sameKind = (a: unknown, b: unknown) => typeof a === typeof b && Array.isArray(a) === Array.isArray(b);

/**
 * `useState` that remembers its value while the coach is away from the screen and moves
 * around the app (and across a reload), then starts over with a fresh visit. `id` is
 * `<screen address>:<what>` (e.g. `/vault:query`), so taking a screen off the bar forgets
 * what was typed on it. Only plain values (text, numbers, true/false, lists of them).
 */
export function useScreenState<T extends string | number | boolean | string[]>(id: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    const kept = readStates()[id];
    return kept !== undefined && sameKind(kept, initial) ? (kept as T) : initial;
  });
  useEffect(() => {
    const all = readStates();
    if (JSON.stringify(value) === JSON.stringify(initial)) {
      if (!(id in all)) return;
      delete all[id];
    } else all[id] = value;
    writeStates(all);
    // `initial` is the screen's starting value, a constant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, value]);
  return [value, setValue];
}
