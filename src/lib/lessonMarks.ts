import { SIM_FPS, STATUS_COLOR, yards } from "./coverage";
import type { Status } from "./coverage";
import { pointAt } from "./motion";
import type { Lesson, StepId } from "./teach";
import type { PlayerNode, Point, Scene } from "./types";

/**
 * The marks a lesson lays over the field: a spotlight on the player a step is
 * about, the quarterback's vision cone, read-order badges joined by the order
 * he works through, and a callout that names what the picture shows. Pure and
 * drawn from the Coverage check's own numbers, so the coach marks nothing by
 * hand and the flat field, the 3D field and the video all read the same marks.
 */

export type Tone = "gold" | "cyan" | "green" | "amber" | "red";

/** The mark colors. The three status colors are the Coverage check's, so a ring means the same everywhere. */
export const TONE_COLOR: Record<Tone, string> = { gold: "#F2B705", cyan: "#3FD3EE", green: STATUS_COLOR.open, amber: STATUS_COLOR.tight, red: STATUS_COLOR.covered };
/** Text that reads on each color (white only on the red, the one that is dark enough for it). */
export const TONE_INK: Record<Tone, string> = { gold: "#0B1524", cyan: "#0B1524", green: "#0B1524", amber: "#0B1524", red: "#FFFFFF" };
export const toneOf = (s: Status): Tone => (s === "open" ? "green" : s === "tight" ? "amber" : "red");

/** A player lit by a spotlight pool and a ring. */
export type Spot = { id: string; tone: Tone };
/** A tag over a player that says what to see. */
export type Callout = { id: string; text: string; tone: Tone };
/** A numbered badge where a receiver's route ends. */
export type ReadBadge = { n: number; id: string; end: Point };

export type StepMarks = {
  spots: Spot[];
  /** The player the Your job spotlight isolates: everything else is dimmed away from him. */
  isolate: string | null;
  /** The quarterback's vision cone is shown (it follows his eyes along the read order). */
  cone: boolean;
  reads: ReadBadge[];
  callouts: Callout[];
};

const NONE: StepMarks = { spots: [], isolate: null, cone: false, reads: [], callouts: [] };

const offense = (scene: Scene) => scene.nodes.filter((n): n is PlayerNode => n.kind === "player" && !n.hidden && !n.ghostOf && n.side === "offense" && !!n.label.trim());

/** The quarterback's id, when the play has a Q. */
export function quarterbackId(scene: Scene): string | null {
  const q = offense(scene).find((n) => n.label.trim().toUpperCase() === "Q");
  return q?.id ?? null;
}

/** Where a player is `t` seconds after the snap, from the lesson's eased frames. */
export const posAt = (lesson: Lesson, id: string, t: number): Point | undefined => pointAt(lesson.motion.offense.get(id) ?? [], Math.min(Math.max(0, t), lesson.result.duration), SIM_FPS);

const smooth = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};

/** The reads the quarterback works through before the throw: read 1 up to the one he throws to. */
export function progression(lesson: Lesson) {
  const rows = [...lesson.result.rows].sort((a, b) => a.read - b.read);
  const target = lesson.result.target;
  const upto = target ? rows.filter((r) => r.read <= target.read) : rows.slice(0, 1);
  return upto.length ? upto : rows.slice(0, 1);
}

/**
 * Where the quarterback's eyes are `t` seconds after the snap: on read 1, then
 * on each next read for an equal share of the time to the throw (moving across
 * in the last quarter of each share), then on the receiver he throws to.
 */
export function eyesAt(lesson: Lesson, t: number): { at: Point; read: number; id: string } | null {
  const list = progression(lesson);
  if (!list.length) return null;
  const { target, throwAt } = lesson.result;
  const where = (id: string) => posAt(lesson, id, t);
  if (target && t >= throwAt) {
    const at = where(target.id);
    return at ? { at, read: target.read, id: target.id } : null;
  }
  const n = list.length;
  const s = (Math.max(0, t) / Math.max(0.05, throwAt)) * n;
  const i = Math.min(n - 1, Math.floor(s));
  const blend = i < n - 1 ? smooth((s - i - 0.75) / 0.25) : 0;
  const a = where(list[i].id);
  const b = i < n - 1 ? where(list[i + 1].id) : a;
  if (!a || !b) return null;
  return { at: { x: a.x + (b.x - a.x) * blend, y: a.y + (b.y - a.y) * blend }, read: list[i + (blend > 0.5 ? 1 : 0)].read, id: list[i + (blend > 0.5 ? 1 : 0)].id };
}

/** How far the cone opens (half the angle, in radians) and how much farther than the receiver it runs. */
export const CONE = { half: 0.2, past: 1.1 };

/** A cone from one point toward another: the angle (radians, 0 along +x) and the length it runs. */
export function coneFrom(from: Point, to: Point, past: number = CONE.past) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  return { angle: Math.atan2(dy, dx), length: dist * past, dist };
}

/** What each step marks. `t` is the play's clock, since the callout for the throw waits for the ball. */
export function marksFor(lesson: Lesson, scene: Scene, step: StepId, who: string, t: number): StepMarks {
  const { result } = lesson;
  const rows = [...result.rows].sort((a, b) => a.read - b.read);
  const qb = quarterbackId(scene);
  const reads = rows.map((r) => ({ n: r.read, id: r.id, end: r.end }));
  if (step === "call") {
    const spots: Spot[] = qb ? [{ id: qb, tone: "cyan" }] : [];
    if (rows[0]) spots.push({ id: rows[0].id, tone: "gold" });
    return { spots, isolate: null, cone: false, reads, callouts: rows[0] ? [{ id: rows[0].id, text: "FIRST READ", tone: "gold" }] : [] };
  }
  if (step === "snap") {
    return { spots: qb ? [{ id: qb, tone: "cyan" }] : [], isolate: null, cone: !!qb && !!rows.length, reads, callouts: [] };
  }
  if (step === "read") {
    const target = result.target;
    const spots: Spot[] = [];
    const callouts: Callout[] = [];
    if (qb) spots.push({ id: qb, tone: "cyan" });
    if (target && t >= result.throwAt) {
      const tone = toneOf(target.status);
      spots.push({ id: target.id, tone });
      callouts.push({ id: target.id, text: target.status === "covered" ? "COVERED" : `${target.status.toUpperCase()} · ${yards(target.sep)} YD`, tone });
    }
    return { spots, isolate: null, cone: !!qb && !!rows.length, reads, callouts };
  }
  if (step === "job") {
    const me = offense(scene).find((n) => n.label.trim().toUpperCase() === who.trim().toUpperCase());
    return me ? { spots: [{ id: me.id, tone: "gold" }], isolate: me.id, cone: false, reads: [], callouts: [{ id: me.id, text: "YOUR JOB", tone: "gold" }] } : NONE;
  }
  return NONE;
}

/** How wide a callout's pill is, in the units of the text size (the display face runs about this wide a letter). */
export const pillWidth = (text: string, size: number) => Math.round(text.length * size * 0.62 + size * 1.6);
