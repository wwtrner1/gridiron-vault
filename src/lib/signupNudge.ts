/**
 * When the Designer asks a signed-out coach to make an account (Wes 2026-11-28: 314 visits, 2 accounts, 0 paid,
 * and the Designer works with no account). Never a wall: drawing, saving and exporting stay open, and the ask
 * is a card over the field the coach can wave off. It comes at the moments a coach has something worth keeping:
 *
 * - `first-save`: the first save in this browser with no account (the old one-time toast's moment).
 * - `plays`: the `PLAYS_NUDGE`th play saved in this browser.
 * - `drawing`: `EDITS_NUDGE` changes in one visit with nothing saved yet, for coaches who draw and never press Save.
 *
 * At most once a visit and `NUDGE_MAX` times per browser. Storage that refuses (a private window) still gets the
 * once-a-visit limit, so the card can't repeat on every save.
 */
export type NudgeReason = "first-save" | "plays" | "drawing";

const KEY = "grid1ronvault.signupnudge.v1";
/** The first-save ask before this card: a browser that already had it has used its first-save moment. */
const OLD_KEY = "grid1ronvault.saveask.v1";

/** Saved plays in this browser that bring the second ask. */
export const PLAYS_NUDGE = 3;
/** Changes on the field in one visit, with nothing saved, that bring the ask. */
export const EDITS_NUDGE = 25;
/** Times the card shows in one browser, ever. */
export const NUDGE_MAX = 3;

type State = { saves: number; shown: number };

let shownThisVisit = false;

function read(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<State>;
      return { saves: Number(s.saves) || 0, shown: Number(s.shown) || 0 };
    }
    // Asked once already by the old toast: count that save and that ask.
    return localStorage.getItem(OLD_KEY) ? { saves: 1, shown: 1 } : { saves: 0, shown: 0 };
  } catch {
    return null;
  }
}

function write(s: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

function take(s: State, reason: NudgeReason): NudgeReason | null {
  if (shownThisVisit || s.shown >= NUDGE_MAX) return null;
  shownThisVisit = true;
  write({ ...s, shown: s.shown + 1 });
  return reason;
}

/** A save with no account just landed in this browser. Returns the reason to show the card, or null. */
export function nudgeAfterSave(): NudgeReason | null {
  const s = read();
  if (!s) return take({ saves: 1, shown: NUDGE_MAX - 1 }, "first-save");
  const next = { ...s, saves: s.saves + 1 };
  if (!write(next)) return take({ saves: 1, shown: NUDGE_MAX - 1 }, "first-save");
  if (next.saves === 1) return take(next, "first-save");
  if (next.saves === PLAYS_NUDGE) return take(next, "plays");
  return null;
}

/** `edits` changes on the field this visit with no account. Returns "drawing" the once it should ask, else null. */
export function nudgeAfterEdits(edits: number): NudgeReason | null {
  if (edits !== EDITS_NUDGE) return null;
  const s = read() ?? { saves: 0, shown: NUDGE_MAX - 1 };
  if (s.saves > 0) return null; // a coach who saves gets asked at the save
  return take(s, "drawing");
}
