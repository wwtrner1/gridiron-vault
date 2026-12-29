import { makePlayer } from "./presets";
import { makePath, makeShape } from "./scene";
import { uid } from "./types";
import type { Point, SceneNode } from "./types";

/**
 * Defense library, from the Grid1ron Design canvas (Designer · assistant,
 * tools…): a front and a coverage make eleven defenders. With assignments
 * on, zone drops show as shaded areas and man coverage as lines to each
 * receiver. Offsets are from the ball; negative dy is the defense's side.
 */
export const FRONTS = ["4-3", "4-4", "3-4", "5-2", "3-3", "4-2-5"] as const;
export const COVERAGES = ["Cover 3", "Cover 1", "Cover 2", "Cover 4", "Man"] as const;
export type Front = (typeof FRONTS)[number];
export type Coverage = (typeof COVERAGES)[number];

/**
 * The offensive line a front aligns on: blockers' offsets across the field
 * from the ball (center at 0) and any tight ends. The layout always calls the
 * strength to the right (+dx); a caller with a left-handed set mirrors the
 * line and receivers, lays the defense out, then mirrors it back.
 */
export type LineSet = { ol: number[]; tes: number[] };
/** An 11-man line 50 apart, as the Formation library draws it, and no tight end. */
export const STANDARD_LINE: LineSet = { ol: [-100, -50, 0, 50, 100], tes: [] };

/** A shoulder: how far off a blocker's middle a shaded defender lines up. */
const SHOULDER = 16;
/** A yard (14.4 units on the half field) further off the ball than the old -26, so linemen never sit on the LOS. */
const DL_DEPTH = -40;
/** A rusher deeper than this (half-field units) is off the line: a blitzer, not a lineman. */
export const OFF_LINE = -52;
const LB_DEPTH = -84;
const EDGE_DEPTH = -66;

type FrontSpot = { dx: number; dy: number; label: string; tag: string; role: "dl" | "lb" };

/** Where the blockers stand, strength right: guards, tackles and the tight end on each side (filled in when missing). */
function blockers(line: LineSet) {
  const ol = [...line.ol].sort((a, b) => a - b);
  const right = ol.filter((x) => x > 8);
  const left = ol.filter((x) => x < -8).reverse();
  const gS = right[0] ?? 50;
  const tS = right.length > 1 ? right[right.length - 1] : gS + 50;
  const gW = left[0] ?? -50;
  const tW = left.length > 1 ? left[left.length - 1] : gW - 50;
  const teS = line.tes.filter((x) => x > tS).sort((a, b) => a - b)[0] ?? null;
  const teW = line.tes.filter((x) => x < tW).sort((a, b) => b - a)[0] ?? null;
  return { gS, tS, gW, tW, teS, teW };
}

/**
 * The front seven, aligned on the line by technique (the numbering in the
 * Playbook language glossary) with a gap for every backer, strength right.
 * Every gap from the weak C to the strong D has an owner, so the front is
 * sound against the run before the coverage is laid over it.
 */
function frontSpots(front: Front, line: LineSet): FrontSpot[] {
  const { gS, tS, gW, tW, teS, teW } = blockers(line);
  const dl = (dx: number, label: string, tag: string): FrontSpot => ({ dx, dy: DL_DEPTH, label, tag, role: "dl" });
  const lb = (dx: number, label: string, tag: string, dy = LB_DEPTH): FrontSpot => ({ dx, dy, label, tag, role: "lb" });
  const fiveW = dl(tW - SHOULDER, "E", "5 technique");
  const fiveS = dl(tS + SHOULDER, "E", "5 technique");
  const zero = dl(0, "N", "0 technique");
  // The strong-side end: outside the tight end when there is one (9), else outside the tackle (5).
  const endS = teS !== null ? dl(teS + SHOULDER, "E", "9 technique") : fiveS;
  const bW = (gW + tW) / 2;
  const bS = (gS + tS) / 2;
  // The Sam: the C gap inside a 9 technique, or the edge (contain) when nobody is outside the tackle.
  const sam = teS !== null ? lb((tS + teS) / 2, "S", "C gap") : lb(tS + 80, "S", "Contain", EDGE_DEPTH);
  const willEdge = teW !== null ? lb(teW - 24, "W", "D gap", EDGE_DEPTH) : lb(tW - 80, "W", "Contain", EDGE_DEPTH);
  const samEdge = teS !== null ? lb(teS + 24, "S", "D gap", EDGE_DEPTH) : lb(tS + 80, "S", "Contain", EDGE_DEPTH);
  switch (front) {
    case "4-3":
      // Over front: the 3 technique to the strength, the 1 technique shaded weak on the center.
      return [fiveW, dl(-SHOULDER, "N", "1 technique"), dl(gS + SHOULDER, "T", "3 technique"), endS, lb(bW, "W", "B gap"), lb(gS / 2, "M", "A gap"), sam];
    case "4-4":
      return [fiveW, dl(-SHOULDER, "N", "1 technique"), dl(gS + SHOULDER, "T", "3 technique"), endS, willEdge, lb(bW, "J", "B gap"), lb(gS / 2, "M", "A gap"), sam];
    case "3-4":
      // Okie: a two-gapping nose, 5 techniques, inside backers in the B gaps and the outside backers on the edge.
      return [fiveW, zero, fiveS, willEdge, lb(bW, "J", "B gap"), lb(bS, "M", "B gap"), samEdge];
    case "5-2":
      return [
        teW !== null ? dl(teW - SHOULDER, "E", "9 technique") : dl(tW - 60, "E", "Contain"),
        dl(tW - SHOULDER, "T", "5 technique"),
        zero,
        dl(tS + SHOULDER, "T", "5 technique"),
        teS !== null ? dl(teS + SHOULDER, "E", "9 technique") : dl(tS + 60, "E", "Contain"),
        lb(bW, "W", "B gap"),
        lb(bS, "M", "B gap"),
      ];
    case "3-3":
      // Stack: the backers sit behind the three down men and fill what the nose leaves.
      return [fiveW, zero, fiveS, lb(bW, "W", "B gap", LB_DEPTH - 2), lb(0, "M", "A gap", LB_DEPTH - 2), lb(bS, "S", "B gap", LB_DEPTH - 2)];
    case "4-2-5":
      // Nickel over front (Wes's Shark set): the four down men of the 4-3, two backers (M weak in the B gap, S strong in the A gap) and five defensive backs, the nickel ($) walked up on the slot.
      // His letters on the down four: B the strong end, T the 3 technique, N the nose, W the weak end.
      return [{ ...fiveW, label: "W" }, dl(-SHOULDER, "N", "1 technique"), dl(gS + SHOULDER, "T", "3 technique"), { ...endS, label: "B" }, lb(bW, "M", "B gap"), lb(gS / 2, "S", "A gap")];
  }
}

/** Secondary alignment per coverage, by label. */
const SHELL: Record<Coverage, Record<string, [number, number]>> = {
  "Cover 3": { CL: [-440, -60], CR: [440, -60], S: [225, -160], FS: [0, -190], R: [-225, -150] },
  "Cover 1": { CL: [-440, -30], CR: [440, -30], S: [60, -140], FS: [0, -210], R: [-225, -120] },
  "Cover 2": { CL: [-420, -35], CR: [420, -35], S: [230, -200], FS: [-230, -200], R: [0, -140] },
  "Cover 4": { CL: [-430, -90], CR: [430, -90], S: [170, -170], FS: [-170, -170], R: [-260, -110] },
  Man: { CL: [-440, -30], CR: [440, -30], S: [200, -110], FS: [0, -210], R: [-200, -110] },
};

const DBS: Record<number, string[]> = { 3: ["CL", "CR", "FS"], 4: ["CL", "CR", "S", "FS"], 5: ["CL", "CR", "S", "FS", "R"] };
/** The 4-2-5's defensive backs by Wes's letters: $ the nickel, R the rover, F the free safety (the corners stay C). */
const NICKEL_LABEL: Record<string, string> = { S: "$", FS: "F" };

export type Zone = { dx: number; dy: number; rx: number; ry: number };
const z = (dx: number, dy: number, rx: number, ry: number): Zone => ({ dx, dy, rx, ry });

const DEEP: Record<string, Zone[]> = {
  thirds: [z(-340, -265, 150, 52), z(0, -280, 150, 52), z(340, -265, 150, 52)],
  halves: [z(-230, -270, 225, 56), z(230, -270, 225, 56)],
  quarters: [z(-390, -265, 118, 50), z(-130, -275, 118, 50), z(130, -275, 118, 50), z(390, -265, 118, 50)],
  middle: [z(0, -280, 210, 56)],
};

const UNDER: Record<number, Zone[]> = {
  1: [z(0, -150, 90, 36)],
  2: [z(-200, -125, 110, 39), z(200, -125, 110, 39)],
  3: [z(-280, -120, 110, 39), z(0, -128, 100, 39), z(280, -120, 110, 39)],
  4: [z(-400, -120, 105, 39), z(-160, -125, 95, 39), z(160, -125, 95, 39), z(400, -120, 105, 39)],
  5: [z(-410, -100, 95, 36), z(-220, -125, 90, 36), z(0, -132, 85, 36), z(220, -125, 90, 36), z(410, -100, 95, 36)],
};

/** Who plays deep, by label, and which deep zones they take. */
const PLAN: Record<Coverage, { deep: string[]; zones: Zone[]; robber?: string; man: boolean }> = {
  "Cover 3": { deep: ["CL", "FS", "CR"], zones: DEEP.thirds, man: false },
  "Cover 2": { deep: ["FS", "S"], zones: DEEP.halves, man: false },
  "Cover 4": { deep: ["CL", "FS", "S", "CR"], zones: DEEP.quarters, man: false },
  "Cover 1": { deep: ["FS"], zones: DEEP.middle, robber: "S", man: true },
  Man: { deep: [], zones: [], man: true },
};

export type Defender = {
  dx: number;
  dy: number;
  label: string;
  job: "rush" | "zone" | "man";
  /** The responsibility tag the drop puts under the token: a technique, a gap or a coverage job ("3 technique", "B gap", "Deep 1/3"). */
  tag?: string;
};
export type Line = { from: number; to: { dx: number; dy: number }; kind: "drop" | "man" | "rush" };
export type DefenseLayout = { defenders: Defender[]; zones: Zone[]; lines: Line[] };

/**
 * Lays out a front and coverage. `receivers` are the offense's eligible
 * players (offsets from the ball); man defenders are matched to them
 * outside-in. With no receivers, man defenders are placed without lines.
 */
export function layoutDefense(
  front: Front,
  coverage: Coverage,
  receivers: { dx: number; dy: number }[] = [],
  line: LineSet = STANDARD_LINE,
): DefenseLayout {
  const shell = SHELL[coverage];
  const plan = PLAN[coverage];
  const seven = frontSpots(front, line);
  const dl = seven.filter((s) => s.role === "dl");
  const lb = seven.filter((s) => s.role === "lb");
  const dbKeys = DBS[11 - dl.length - lb.length];

  const defenders: Defender[] = [
    ...dl.map(({ dx, dy, label, tag }): Defender => ({ dx, dy, label, tag, job: "rush" })),
    ...lb.map(({ dx, dy, label, tag }): Defender => ({ dx, dy, label, tag, job: "zone" })),
    ...dbKeys.map((k): Defender => {
      const [dx, dy] = shell[k];
      return { dx, dy, label: k === "CL" || k === "CR" ? "C" : front === "4-2-5" ? NICKEL_LABEL[k] ?? k : k, job: "zone" };
    }),
  ];
  const keyOf = (i: number) => (i >= dl.length + lb.length ? dbKeys[i - dl.length - lb.length] : null);
  const zones: Zone[] = [];
  const lines: Line[] = [];
  const taken = new Set<number>();

  // Deep zones: the named defenders, or the nearest free defensive back if the front has none.
  plan.deep.forEach((key, zi) => {
    const zone = plan.zones[zi];
    let i = defenders.findIndex((_, j) => keyOf(j) === key && !taken.has(j));
    if (i < 0) i = nearest(defenders, zone.dx, (j) => keyOf(j) !== null && !taken.has(j));
    if (i < 0) return;
    taken.add(i);
    zones.push(zone);
    lines.push({ from: i, to: { dx: zone.dx, dy: zone.dy }, kind: "drop" });
  });

  const coverers = defenders.map((_, i) => i).filter((i) => defenders[i].job !== "rush" && !taken.has(i));

  if (plan.robber) {
    const zone = UNDER[1][0];
    let i = coverers.find((j) => keyOf(j) === plan.robber);
    if (i === undefined) i = coverers.find((j) => defenders[j].label === "M");
    if (i !== undefined) {
      taken.add(i);
      if (keyOf(i)) defenders[i].tag = "Robber";
      zones.push(zone);
      lines.push({ from: i, to: { dx: zone.dx, dy: zone.dy }, kind: "drop" });
    }
  }

  const free = coverers.filter((i) => !taken.has(i));
  if (plan.man) {
    // Outside receivers first, each to the nearest free defender; spares rush.
    const order = [...receivers].sort((a, b) => Math.abs(b.dx) - Math.abs(a.dx));
    const left = new Set(free);
    for (const r of order) {
      const i = nearest(defenders, r.dx, (j) => left.has(j));
      if (i < 0) break;
      left.delete(i);
      // A backer in man coverage plays his man, not his gap: the tag says so.
      defenders[i] = { ...defenders[i], job: "man", tag: "Man" };
      lines.push({ from: i, to: r, kind: "man" });
    }
    if (receivers.length) for (const i of left) defenders[i].job = "rush";
    else for (const i of left) defenders[i].job = "man";
  } else {
    // Underneath zones, one per free defender, matched left to right.
    const set = UNDER[Math.min(free.length, 5)] ?? [];
    const byX = [...free].sort((a, b) => defenders[a].dx - defenders[b].dx);
    const extra = byX.length - set.length;
    // Too many for the zones: the defender nearest the middle blitzes.
    const blitz = new Set(
      [...byX].sort((a, b) => Math.abs(defenders[a].dx) - Math.abs(defenders[b].dx)).slice(0, Math.max(0, extra)),
    );
    const droppers = byX.filter((i) => !blitz.has(i));
    droppers.forEach((i, k) => {
      const zone = set[k];
      zones.push(zone);
      lines.push({ from: i, to: { dx: zone.dx, dy: zone.dy }, kind: "drop" });
    });
    for (const i of blitz) defenders[i].job = "rush";
  }

  defenders.forEach((d, i) => {
    if (d.job === "rush") lines.push({ from: i, to: rushTo(d), kind: "rush" });
  });

  // The front seven keep their technique or gap; the secondary is tagged by its coverage job.
  return tagCoverage({ defenders, zones, lines });
}

/** Where a rusher's short line ends: up through his gap, a step outside when he isn't on the ball. */
export function rushTo(d: { dx: number; dy: number }) {
  const out = d.dx === 0 ? 0 : Math.sign(d.dx) * 6;
  return { dx: d.dx + out, dy: d.dy + 22 + (d.dy < OFF_LINE ? 30 : 0) };
}

/**
 * Coverage jobs for every defender the layout hasn't tagged: rushers and
 * blitzers, man defenders, the deep zones by how many there are (thirds,
 * halves, quarters) and the underneath ones by where they sit.
 */
export function tagCoverage(layout: DefenseLayout): DefenseLayout {
  const drops = new Map<number, { dx: number; dy: number }>();
  for (const l of layout.lines) if (l.kind === "drop") drops.set(l.from, l.to);
  const deepOf = (i: number) => {
    const to = drops.get(i);
    return !!to && to.dy <= -230;
  };
  const deepCount = layout.defenders.filter((d, i) => d.job === "zone" && deepOf(i)).length;
  const deepName = deepCount === 1 ? "Deep middle" : deepCount === 2 ? "Deep 1/2" : deepCount === 4 ? "Deep 1/4" : "Deep 1/3";
  const defenders = layout.defenders.map((d, i): Defender => {
    if (d.tag) return d;
    if (d.job === "rush") return { ...d, tag: d.dy < OFF_LINE ? "Blitz" : "Rush" };
    if (d.job === "man") return { ...d, tag: "Man" };
    const to = drops.get(i);
    if (!to) return { ...d, tag: "Zone" };
    if (deepOf(i)) return { ...d, tag: deepName };
    const across = Math.abs(to.dx);
    return { ...d, tag: across >= 250 ? "Flat" : across < 60 ? "Middle hook" : "Hook/curl" };
  });
  return { ...layout, defenders };
}

function nearest(defenders: Defender[], dx: number, ok: (i: number) => boolean): number {
  let best = -1;
  let bestD = Infinity;
  defenders.forEach((d, i) => {
    if (!ok(i)) return;
    const dist = Math.abs(d.dx - dx);
    if (dist < bestD) {
      bestD = dist;
      best = i;
    }
  });
  return best;
}

export const DEFENSE_INK = "#9e3428";
export const ZONE_FILL = "#e8f3fb";
export const ZONE_STROKE = "#1c567f";

export const describeDefense = (front: Front, coverage: Coverage, show: boolean) =>
  `${front} ${coverage}${!show ? "" : coverage === "Man" ? " with man coverage lines shown" : coverage === "Cover 1" ? " with zone drops and man lines shown" : " with zone drops shown"}`;

/** Scene nodes for a laid-out defense around the ball at `ball`, all in one group. */
export function defenseNodes(layout: DefenseLayout, ball: Point, show: boolean, z: number, tags = false): SceneNode[] {
  const group = uid("grp");
  const at = (dx: number, dy: number): Point => ({ x: ball.x + dx, y: ball.y + dy });
  const nodes: SceneNode[] = [];
  if (show) {
    for (const zone of layout.zones) {
      const c = at(zone.dx, zone.dy);
      nodes.push({
        ...makeShape("ellipse", c, zone.rx * 2, zone.ry * 2, ZONE_STROKE, 0),
        name: "Coverage zone",
        fill: ZONE_FILL,
        fillOpacity: 0.85,
        width: 1.6,
        dash: "dashed",
      });
    }
    for (const line of layout.lines) {
      const d = layout.defenders[line.from];
      const from = at(d.dx, d.dy);
      const to = at(line.to.dx, line.to.dy);
      const pts = [{ x: 0, y: 0 }, { x: to.x - from.x, y: to.y - from.y }];
      const path =
        line.kind === "rush"
          ? { ...makePath("line", from, pts, DEFENSE_INK, 2, 0), name: `${d.label} rush`, endCap: "none" as const }
          : {
              ...makePath("dashed", from, pts, ZONE_STROKE, 2, 0),
              name: line.kind === "man" ? `${d.label} man` : `${d.label} drop`,
              endCap: line.kind === "man" ? ("arrow" as const) : ("dot" as const),
            };
      nodes.push(path);
    }
  }
  for (const d of layout.defenders) {
    const p = at(d.dx, d.dy);
    nodes.push({
      ...makePlayer(
        { code: d.label, label: d.label, title: `Defender ${d.label}`, hint: "", shape: "circle", fill: "transparent", stroke: DEFENSE_INK, textColor: DEFENSE_INK, side: "defense" },
        p.x,
        p.y,
      ),
      // Same size as an offensive token, so a defender's letter reads as large as the offense's.
      outlineStyle: "none",
      ...(tags && d.tag ? { job: d.tag } : {}),
    });
  }
  return nodes.map((n, i) => ({ ...n, groupId: group, z: z + i }));
}

/** 5-on-5 flag looks for the Opponent front: one rusher and four in coverage. */
export const FLAG_LOOKS = ["1 rush · Cover 2", "1 rush · Cover 3", "1 rush · Man"] as const;
export type FlagLook = (typeof FLAG_LOOKS)[number];

/** 7-on-7 looks for the Opponent front and the Coverage check: seven in coverage, no rush (`layoutSeven`). */
export const SEVEN_LOOKS = ["Cover 1", "Cover 2", "Cover 3", "Man"] as const;
export type SevenLook = (typeof SEVEN_LOOKS)[number];
/** What a coach calls each 7-on-7 look. */
export const SEVEN_NAME: Record<SevenLook, string> = { "Cover 1": "Cover 1", "Cover 2": "Cover 2", "Cover 3": "Cover 3", Man: "Cover 0 (all man)" };

/**
 * A 5-on-5 flag defense around the ball. The rusher lines up `rushUnits` off
 * the ball (the league's rush line), so the look is legal as drawn; man
 * defenders take the receivers outside-in.
 */
export function layoutFlagDefense(look: FlagLook, rushUnits: number, receivers: { dx: number; dy: number }[] = []): DefenseLayout {
  const rush = Math.max(30, rushUnits);
  const defenders: Defender[] = [{ dx: 0, dy: -rush, label: "R", job: "rush", tag: "Rush" }];
  const zones: Zone[] = [];
  const lines: Line[] = [{ from: 0, to: { dx: 0, dy: 26 }, kind: "rush" }];
  const add = (dx: number, dy: number, label: string, zone?: Zone) => {
    defenders.push({ dx, dy, label, job: zone ? "zone" : "man" });
    if (zone) {
      zones.push(zone);
      lines.push({ from: defenders.length - 1, to: { dx: zone.dx, dy: zone.dy }, kind: "drop" });
    }
  };
  if (look === "1 rush · Cover 2") {
    add(-300, -60, "C", z(-320, -110, 110, 36));
    add(300, -60, "C", z(320, -110, 110, 36));
    add(-170, -200, "S", z(-200, -260, 200, 52));
    add(170, -200, "S", z(200, -260, 200, 52));
  } else if (look === "1 rush · Cover 3") {
    add(-300, -90, "C", z(-320, -250, 130, 48));
    add(300, -90, "C", z(320, -250, 130, 48));
    add(0, -200, "S", z(0, -270, 130, 48));
    add(0, -110 - Math.min(40, rush / 4), "M", z(0, -130, 150, 38));
  } else {
    const spots: [number, number, string][] = [[-300, -40, "C"], [300, -40, "C"], [-120, -110, "S"], [120, -110, "S"]];
    spots.forEach(([dx, dy, label]) => add(dx, dy, label));
    const order = [...receivers].sort((a, b) => Math.abs(b.dx) - Math.abs(a.dx));
    const left = new Set([1, 2, 3, 4]);
    for (const r of order) {
      const i = nearest(defenders, r.dx, (j) => left.has(j));
      if (i < 0) break;
      left.delete(i);
      lines.push({ from: i, to: r, kind: "man" });
    }
  }
  return tagCoverage({ defenders, zones, lines });
}

type Spot = { dx: number; dy: number; label: string };
type Zone7 = { dx: number; dy: number; rx: number; ry: number };
const zone7 = (dx: number, dy: number, rx: number, ry: number): Zone7 => ({ dx, dy, rx, ry });

/** 7-on-7 passing: seven in coverage and no rush. */
export function layoutSeven(kind: SevenLook, receivers: { dx: number; dy: number }[]): DefenseLayout {
  const out: DefenseLayout = { defenders: [], zones: [], lines: [] };
  const zoneMan = (spot: Spot, zone: Zone7) => {
    out.defenders.push({ ...spot, job: "zone" });
    out.zones.push(zone);
    out.lines.push({ from: out.defenders.length - 1, to: { dx: zone.dx, dy: zone.dy }, kind: "drop" });
  };
  const manUp = (spots: Spot[]) => {
    const start = out.defenders.length;
    spots.forEach((s) => out.defenders.push({ ...s, job: "man" }));
    const left = new Set(spots.map((_, i) => start + i));
    for (const r of [...receivers].sort((a, b) => Math.abs(b.dx) - Math.abs(a.dx))) {
      let best = -1;
      let bestD = Infinity;
      for (const i of left) {
        const d = Math.abs(out.defenders[i].dx - r.dx);
        if (d < bestD) (bestD = d), (best = i);
      }
      if (best < 0) break;
      left.delete(best);
      out.lines.push({ from: best, to: r, kind: "man" });
    }
    // Spare men sit underneath in the middle as a robber.
    for (const i of left) {
      out.defenders[i].job = "zone";
      const z = zone7(0, -130, 120, 40);
      out.zones.push(z);
      out.lines.push({ from: i, to: { dx: z.dx, dy: z.dy }, kind: "drop" });
    }
  };
  const press: Spot[] = [
    { dx: -400, dy: -40, label: "C" },
    { dx: 400, dy: -40, label: "C" },
    { dx: -200, dy: -60, label: "N" },
    { dx: 200, dy: -60, label: "N" },
    { dx: -60, dy: -90, label: "M" },
    { dx: 60, dy: -90, label: "W" },
  ];
  if (kind === "Man") {
    manUp([...press, { dx: 0, dy: -150, label: "S" }]);
  } else if (kind === "Cover 1") {
    zoneMan({ dx: 0, dy: -210, label: "FS" }, zone7(0, -280, 220, 56));
    manUp(press);
  } else if (kind === "Cover 2") {
    zoneMan({ dx: -230, dy: -200, label: "S" }, zone7(-230, -270, 225, 56));
    zoneMan({ dx: 230, dy: -200, label: "S" }, zone7(230, -270, 225, 56));
    [zone7(-400, -110, 105, 39), zone7(-200, -125, 95, 39), zone7(0, -130, 90, 39), zone7(200, -125, 95, 39), zone7(400, -110, 105, 39)].forEach((z, i) =>
      zoneMan({ dx: z.dx, dy: i === 0 || i === 4 ? -40 : -80, label: i === 0 || i === 4 ? "C" : i === 2 ? "M" : "N" }, z),
    );
  } else {
    [zone7(-340, -265, 150, 52), zone7(0, -280, 150, 52), zone7(340, -265, 150, 52)].forEach((z, i) =>
      zoneMan({ dx: z.dx === 0 ? 0 : Math.sign(z.dx) * 400, dy: i === 1 ? -200 : -70, label: i === 1 ? "FS" : "C" }, z),
    );
    [zone7(-300, -120, 110, 39), zone7(-100, -128, 100, 39), zone7(100, -128, 100, 39), zone7(300, -120, 110, 39)].forEach((z, i) =>
      zoneMan({ dx: z.dx, dy: -80, label: i === 0 || i === 3 ? "N" : i === 1 ? "M" : "W" }, z),
    );
  }
  return tagCoverage(out);
}


/** A defense turned left to right about the ball: defenders, zones and drop spots all change sign across the field. */
export function mirrorDefense(layout: DefenseLayout): DefenseLayout {
  return {
    defenders: layout.defenders.map((d) => ({ ...d, dx: -d.dx })),
    zones: layout.zones.map((zn) => ({ ...zn, dx: -zn.dx })),
    lines: layout.lines.map((l) => ({ ...l, to: { ...l.to, dx: -l.to.dx } })),
  };
}
