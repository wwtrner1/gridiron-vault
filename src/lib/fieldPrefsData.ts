/**
 * The field controls' data and checks, with no React, so the team brand (which the API function loads) can hold them
 * and check them with the same code the browser uses. The store is in fieldPrefs.ts.
 */
import { cleanRules, DEFAULT_RULES, type RuleLines } from "./rules";

export type HashStyle = "hs" | "college" | "pro" | "none";
export type FieldContrast = "soft" | "standard" | "high";
export type FieldPrefs = {
  /** Snap-to-grid spacing in canvas units; 0 is off. */
  grid: number;
  /** How close (canvas units) a click must land to a player to start or end on him. */
  snapRadius: number;
  hashes: HashStyle;
  contrast: FieldContrast;
  /** The small "LOS" tag beside the line of scrimmage, in the side margin. */
  losLabel: boolean;
  /** Snap lines to players (the drawing bar's Snap, S). */
  snapPlayers: boolean;
};

/**
 * Hash marks as a share of the field's width from each sideline: high school
 * 53'4", college 60', pro 70'9" in from a 160-foot-wide field.
 */
export const HASHES: { id: HashStyle; label: string; at: number; hint: string }[] = [
  { id: "hs", label: "High school", at: 53.33 / 160, hint: "53 ft 4 in from each sideline, splitting the field in thirds." },
  { id: "college", label: "College", at: 60 / 160, hint: "60 ft from each sideline." },
  { id: "pro", label: "Pro", at: 70.75 / 160, hint: "70 ft 9 in from each sideline, close to the middle." },
  { id: "none", label: "None", at: 0, hint: "No hash marks, for flag fields and teaching diagrams." },
];

export const CONTRASTS: { id: FieldContrast; label: string; hint: string }[] = [
  { id: "soft", label: "Soft", hint: "Faint yard lines, so the play is all that stands out. Saves toner." },
  { id: "standard", label: "Standard", hint: "The usual GridIronVault field." },
  { id: "high", label: "High", hint: "Darker yard lines and numbers for projectors, phones in sunlight and faded printers." },
];

export const GRID_SIZES: { value: number; label: string }[] = [
  { value: 0, label: "Off" },
  { value: 10, label: "Fine" },
  { value: 20, label: "Medium" },
  { value: 40, label: "Coarse" },
];

export const SNAP_RADII: { value: number; label: string }[] = [
  { value: 14, label: "Tight" },
  { value: 26, label: "Normal" },
  { value: 44, label: "Wide" },
];

export const DEFAULT_FIELD_PREFS: FieldPrefs = { grid: 0, snapRadius: 26, hashes: "hs", contrast: "standard", losLabel: true, snapPlayers: true };

const pick = <T,>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

/** Holds unknown or stale values to the choices on offer. */
export function cleanFieldPrefs(raw: unknown): FieldPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<FieldPrefs>;
  const d = DEFAULT_FIELD_PREFS;
  return {
    grid: pick(r.grid, GRID_SIZES.map((g) => g.value), d.grid),
    snapRadius: pick(r.snapRadius, SNAP_RADII.map((s) => s.value), d.snapRadius),
    hashes: pick(r.hashes, HASHES.map((h) => h.id), d.hashes),
    contrast: pick(r.contrast, CONTRASTS.map((c) => c.id), d.contrast),
    losLabel: typeof r.losLabel === "boolean" ? r.losLabel : d.losLabel,
    snapPlayers: typeof r.snapPlayers === "boolean" ? r.snapPlayers : d.snapPlayers,
  };
}

/**
 * Everything Field controls holds, as it rides on the account (TeamBrand.field): the field prefs above and the league
 * rule lines (rules.ts), so every device draws and checks the same way.
 */
export type FieldSettings = FieldPrefs & { rules: RuleLines };

export const DEFAULT_FIELD_SETTINGS: FieldSettings = { ...DEFAULT_FIELD_PREFS, rules: DEFAULT_RULES };

/** Field settings an account sent, held to what the Designer can draw; undefined when there are none. */
export function cleanFieldSettings(raw: unknown): FieldSettings | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  return { ...cleanFieldPrefs(raw), rules: cleanRules((raw as { rules?: unknown }).rules) };
}

/** True when two copies of the settings say the same thing. */
export const sameFieldSettings = (a: unknown, b: unknown) => JSON.stringify(cleanFieldSettings(a)) === JSON.stringify(cleanFieldSettings(b));
