import { useSyncExternalStore } from "react";
import { cleanFieldPrefs, DEFAULT_FIELD_PREFS, type FieldPrefs } from "./fieldPrefsData";

export * from "./fieldPrefsData";

/**
 * Field Controls: how the coach likes the field drawn and how drawing snaps.
 * Kept in this browser and copied to the account while signed in (fieldSync.ts),
 * so every device draws the same way. The canvas, thumbnails, Run play and every
 * export read the same values, so what the coach sees is what prints.
 */
const KEY = "grid1ronvault.field.v1";

/** The drawing bar's Snap used to be its own per-browser switch (drawAids); a browser that has no saved choice yet keeps it. */
const LEGACY_AIDS_KEY = "grid1ronvault.drawAids.v1";

function read(): FieldPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const prefs = cleanFieldPrefs(raw);
    if (raw && typeof raw === "object" && typeof (raw as { snapPlayers?: unknown }).snapPlayers === "boolean") return prefs;
    try {
      const old = JSON.parse(localStorage.getItem(LEGACY_AIDS_KEY) ?? "null");
      if (old && typeof old === "object" && typeof old.snap === "boolean") return { ...prefs, snapPlayers: old.snap };
    } catch {
      /* no old value */
    }
    return prefs;
  } catch {
    return DEFAULT_FIELD_PREFS;
  }
}

let state = read();
const listeners = new Set<() => void>();

export const fieldPrefsStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  set(patch: Partial<FieldPrefs>) {
    state = cleanFieldPrefs({ ...state, ...patch });
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage blocked: the choice still holds this session */
    }
    listeners.forEach((l) => l());
  },
};

/** The coach's field controls; also safe inside renderToStaticMarkup for exports. */
export const useFieldPrefs = () => useSyncExternalStore(fieldPrefsStore.subscribe, fieldPrefsStore.get, fieldPrefsStore.get);
