import type { TokenPreset } from "./presets";

/**
 * Formation library, from the Grid1ron Design canvas (Designer · assistant,
 * tools…): pick a game type, a personnel group and a formation, and the set
 * is built for you. 11-man adds the offensive line; personnel sets the RB
 * and TE count; 7v7 drops the line and the back; 5v5 flag is Q, C and three.
 */
export type GameType = "5v5" | "7v7" | "11";

export const GAME_TYPES: { id: GameType; label: string }[] = [
  { id: "5v5", label: "5-on-5" },
  { id: "7v7", label: "7-on-7" },
  { id: "11", label: "11-man" },
];

export type Personnel = { code: string; rb: number; te: number; wr: number };

export const PERSONNEL: Personnel[] = [
  { code: "11", rb: 1, te: 1, wr: 3 },
  { code: "10", rb: 1, te: 0, wr: 4 },
  { code: "12", rb: 1, te: 2, wr: 2 },
  { code: "13", rb: 1, te: 3, wr: 1 },
  { code: "20", rb: 2, te: 0, wr: 3 },
  { code: "21", rb: 2, te: 1, wr: 2 },
  { code: "22", rb: 2, te: 2, wr: 1 },
  { code: "23", rb: 2, te: 3, wr: 0 },
  { code: "00", rb: 0, te: 0, wr: 5 },
];

export const personnelLabel = (p: Personnel) => `${p.code} · ${p.rb} RB, ${p.te} TE, ${p.wr} WR`;

/** [dx, dy, preferred token codes]: dx from the ball, dy behind the line. */
type Spot = [number, number, string[]?];

type Formation = {
  name: string;
  note: string;
  qb: Spot;
  /** Backfield spots, tailback first. Backs with no spot split out as receivers. */
  backs: Spot[];
  /** Receiver spots in the order they fill. */
  spots: Spot[];
  /** Tight-end spots (11-man only), in the order they fill. */
  te?: Spot[];
  /** 5v5 flag: how many backs, and an optional receiver order of its own. */
  five: { backs: number; spots?: Spot[] };
  /** Drawn for 11-man only, so the 5-on-5 and 7-on-7 lists leave it out. */
  eleven?: true;
  /** The personnel group the formation is drawn for ("21"); the pickers switch to it with the formation. */
  personnel?: string;
  /** The line beside the center when it isn't a guard and a tackle each side (an unbalanced line). */
  line?: [number, string][];
};

const W = 400; // wide (a corner from here still ends on the field)
const S = 290; // slot
const I = 200; // inside
const TE_RIGHT: Spot[] = [[150, 4], [-150, 4], [196, 40]];
const UNDER: Spot = [0, 40];
const GUN: Spot = [0, 72];

const BASE: Formation[] = [
  {
    name: "Trips Right",
    note: "Three receivers to the right — floods a third of the field fast.",
    qb: [0, 70],
    backs: [[0, 140], [-60, 140]],
    spots: [[W, 4, ["Z"]], [-W, 4, ["X"]], [S, 26, ["H", "Y"]], [I, 4, ["Y", "H"]], [-S, 26]],
    five: { backs: 0, spots: [[W, 4, ["Z"]], [S, 26, ["H", "Y"]], [I, 4, ["Y", "H"]]] },
  },
  {
    name: "Doubles",
    note: "Two receivers each side — balanced, hard to shade.",
    qb: GUN,
    backs: [[-56, 72], [56, 72]],
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [-S, 26, ["H", "Y"]], [S, 26, ["Y", "H"]], [-I, 4]],
    five: { backs: 1 },
  },
  {
    name: "Bunch Right",
    note: "Three receivers tight together on the right for natural rubs.",
    qb: GUN,
    backs: [[-56, 72], [56, 72]],
    spots: [[-W, 4, ["X"]], [300, 4, ["Z"]], [255, 42, ["H", "Y"]], [210, 4, ["Y", "H"]], [-S, 26]],
    five: { backs: 0, spots: [[300, 4, ["Z"]], [255, 42, ["H", "Y"]], [210, 4, ["Y", "H"]]] },
  },
  {
    name: "Empty",
    note: "No backs — every eligible receiver releases on the snap.",
    qb: GUN,
    backs: [],
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [-S, 26, ["H", "Y"]], [S, 26, ["Y", "H"]], [230, 4], [-230, 4]],
    five: { backs: 0, spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [S, 26, ["H", "Y"]]] },
  },
  {
    name: "I Formation",
    note: "Both backs stacked behind the quarterback for downhill runs.",
    qb: UNDER,
    backs: [[0, 150], [0, 98]],
    spots: [[-W, 4, ["X"]], [W, 26, ["Z"]], [-S, 26, ["H", "Y"]], [S, 26], [-I, 4]],
    five: { backs: 2, spots: [[-W, 4, ["X"]]] },
  },
  {
    name: "Pro Set",
    note: "Split backs under center — play-action and both-way runs.",
    qb: UNDER,
    backs: [[-62, 120], [62, 120]],
    spots: [[-W, 4, ["X"]], [W, 26, ["Z"]], [-S, 26, ["H", "Y"]], [S, 26], [-I, 4]],
    five: { backs: 2, spots: [[W, 26, ["Z"]]] },
  },
  {
    name: "Single Back",
    note: "One back behind an under-center quarterback.",
    qb: UNDER,
    backs: [[0, 130], [-62, 120]],
    spots: [[-W, 4, ["X"]], [W, 26, ["Z"]], [-S, 26, ["H", "Y"]], [S, 26, ["Y", "H"]], [-I, 4]],
    five: { backs: 1 },
  },
  {
    name: "Pistol",
    note: "Short shotgun with the back directly behind the quarterback.",
    qb: [0, 62],
    backs: [[0, 130], [-62, 120]],
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [-S, 26, ["H", "Y"]], [S, 26, ["Y", "H"]], [-I, 4]],
    five: { backs: 1 },
  },
  {
    name: "Shotgun Spread",
    note: "Receivers split wide on both edges to stretch the flats.",
    qb: GUN,
    backs: [[56, 72], [-56, 72]],
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [-S + 40, 26, ["H", "Y"]], [S - 40, 26, ["Y", "H"]], [I - 60, 26]],
    five: { backs: 1 },
  },
  {
    name: "Goal Line",
    note: "Everyone tight — short-yardage power.",
    qb: UNDER,
    backs: [[0, 130], [0, 90], [-56, 100]],
    spots: [[-230, 4, ["X"]], [230, 26, ["Z"]], [-190, 30], [190, 30]],
    te: [[150, 4], [-150, 4], [196, 40], [-196, 40]],
    five: { backs: 1, spots: [[-200, 4, ["X"]], [200, 4, ["Z"]]] },
  },
];

/** Flips a formation left-for-right; X and Z trade letters so X stays on the left. */
function mirror(f: Formation, name: string, note: string): Formation {
  const swap = (codes?: string[]) => codes?.map((c) => (c === "X" ? "Z" : c === "Z" ? "X" : c));
  const flip = (spots: Spot[]) => spots.map(([x, y, c]): Spot => [-x, y, swap(c)]);
  return {
    ...f,
    name,
    note,
    backs: flip(f.backs),
    spots: flip(f.spots),
    te: flip(f.te ?? TE_RIGHT),
    five: { ...f.five, spots: f.five.spots && flip(f.five.spots) },
  };
}

/*
 * Wes's 11-man formations (2026-12-18), from his alignment deck, his call sheet by formation and
 * his unbalanced-line sheet. His letters are T (tailback), F (fullback), S (slot), Y (tight end),
 * U (second tight end), X and Z. Here the tailback wears the orange H token and the slot the
 * purple S token, as everywhere else in the app (T is a tackle on our line); F, U and V are plain
 * lettered tokens (`label:F`). Each is drawn for one personnel group (`personnel`) and still lays
 * out for the others: receiver spots past the drawn ones are spares.
 */
const PISTOL: Spot = [0, 62];
/** Tight ends for a pro set: Y on the right, a second on the left, a third as a wing. */
const TE_PRO: Spot[] = [[150, 4, ["Y"]], [-150, 4, ["label:U"]], [196, 40, ["label:V"]]];
/** I backs: tailback deep, fullback in front of him. */
const I_BACKS: Spot[] = [[0, 150, ["RB"]], [0, 98, ["label:F"]]];
/** One back behind the quarterback, and where a second one goes when the personnel has two. */
const DOT: Spot[] = [[0, 130, ["RB"]], [-62, 110, ["label:F"]]];
/** One back beside a shotgun quarterback, a step deeper, on the strong (right) or weak side. */
const gunBack = (side: 1 | -1): Spot[] => [[side * 56, 102, ["RB"]], [-side * 56, 102, ["label:F"]]];
/** Tackle over: the left tackle lines up outside the right tackle, so four linemen stand right of the center. */
const TACKLE_OVER: [number, string][] = [[-50, "G"], [50, "G"], [100, "T"], [150, "T"]];

const eleven = (personnel: string, f: Omit<Formation, "five" | "eleven" | "personnel">): Formation => ({
  ...f,
  eleven: true,
  personnel,
  five: { backs: 1 },
});

const ELEVEN: Formation[] = [
  eleven("21", {
    name: "Dallas Pro",
    note: "I backs, Y tight on the right with Z off the line outside him, X split left. T is the orange H, F the fullback.",
    qb: UNDER,
    backs: I_BACKS,
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [330, 26, ["Z"]], [-S, 26, ["H"]], [250, 26], [-I, 4]],
  }),
  eleven("21", {
    name: "Twins Nub I",
    note: "I backs with both receivers left and the tight end alone on the right (the nub side).",
    qb: UNDER,
    backs: I_BACKS,
    te: TE_PRO,
    spots: [[-390, 4, ["X"]], [-260, 26, ["Z"]], [330, 26, ["H"]], [250, 26], [-I, 4]],
  }),
  eleven("20", {
    name: "Twin Pro I",
    note: "Shotgun with a back each side of the quarterback, twins right and X left. No tight end.",
    qb: GUN,
    backs: [[-56, 72, ["RB"]], [56, 72, ["label:F"]]],
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [250, 26, ["H"]], [-250, 26], [-I, 4]],
  }),
  eleven("21", {
    name: "Dallas Pro Pistol Right",
    note: "Pistol with the fullback beside the quarterback on the right and Y flexed off the right tackle.",
    qb: PISTOL,
    backs: [[0, 130, ["RB"]], [56, 62, ["label:F"]]],
    te: [[240, 32, ["Y"]], [-150, 4, ["label:U"]], [150, 4, ["label:V"]]],
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [-S, 26, ["H"]], [320, 26], [-I, 4]],
  }),
  eleven("21", {
    name: "Dallas Pro Pistol Left",
    note: "Pistol with the fullback beside the quarterback on the left and Y flexed off the right tackle.",
    qb: PISTOL,
    backs: [[0, 130, ["RB"]], [-56, 62, ["label:F"]]],
    te: [[240, 32, ["Y"]], [-150, 4, ["label:U"]], [150, 4, ["label:V"]]],
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [-S, 26, ["H"]], [320, 26], [-I, 4]],
  }),
  eleven("11", {
    name: "Twins Dallas",
    note: "One back, Y tight right with Z outside him, and twins left: X on the line, the slot inside him.",
    qb: UNDER,
    backs: DOT,
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [-250, 26, ["H"]], [330, 26, ["Z"]], [250, 26], [-I, 4]],
  }),
  eleven("11", {
    name: "Trey",
    note: "Tight end and two receivers right, X alone on the left. Also called Slot Spread under center.",
    qb: UNDER,
    backs: DOT,
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [250, 26, ["H"]], [390, 26, ["Z"]], [-S, 26], [-I, 4]],
  }),
  eleven("10", {
    name: "Twins",
    note: "Shotgun, two receivers each side with the back on the left of the quarterback. Y is the left slot.",
    qb: GUN,
    backs: gunBack(-1),
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [-250, 26, ["Y"]], [250, 26, ["H"]], [-I + 60, 26]],
  }),
  eleven("10", {
    name: "Spread",
    note: "Shotgun trips right with X alone on the left and the back strong. Also called Spread Strong Gun.",
    qb: GUN,
    backs: gunBack(1),
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [W, 4, ["Z"]], [210, 26, ["Y"]], [300, 26, ["H"]], [-S, 26]],
  }),
  eleven("11", {
    name: "Twin Slot Pistol",
    note: "Pistol, twins right with Z on the line, X left and Y off the left tackle as a wing.",
    qb: PISTOL,
    backs: DOT,
    te: [[-150, 26, ["Y"]], [150, 4, ["label:U"]], [196, 40, ["label:V"]]],
    spots: [[-340, 4, ["X"]], [255, 26, ["H"]], [W, 4, ["Z"]], [-250, 26], [I, 26]],
  }),
  eleven("11", {
    name: "Twin Slot Strong Gun",
    note: "Twin Slot from the shotgun with the back on the twins side.",
    qb: GUN,
    backs: gunBack(1),
    te: [[-150, 26, ["Y"]], [150, 4, ["label:U"]], [196, 40, ["label:V"]]],
    spots: [[-340, 4, ["X"]], [255, 26, ["H"]], [W, 4, ["Z"]], [-250, 26], [I, 26]],
  }),
  eleven("11", {
    name: "Twin Slot Weak Gun",
    note: "Twin Slot from the shotgun with the back away from the twins.",
    qb: GUN,
    backs: gunBack(-1),
    te: [[-150, 26, ["Y"]], [150, 4, ["label:U"]], [196, 40, ["label:V"]]],
    spots: [[-340, 4, ["X"]], [255, 26, ["H"]], [W, 4, ["Z"]], [-250, 26], [I, 26]],
  }),
  eleven("11", {
    name: "Slot Spread Pistol",
    note: "Pistol with the tight end and two receivers right, X alone on the left.",
    qb: PISTOL,
    backs: DOT,
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [255, 26, ["H"]], [380, 26, ["Z"]], [-S, 26], [-I, 4]],
  }),
  eleven("11", {
    name: "Slot Spread Strong Gun",
    note: "Shotgun, back strong, Y off the right tackle as a wing with the slot and Z outside him, X tight to the left.",
    qb: GUN,
    backs: gunBack(1),
    te: [[150, 26, ["Y"]], [-150, 4, ["label:U"]], [-196, 40, ["label:V"]]],
    spots: [[-270, 4, ["X"]], [285, 26, ["H"]], [390, 4, ["Z"]], [-370, 26], [I + 20, 4]],
  }),
  eleven("11", {
    name: "Trey Weak Gun",
    note: "Trey from the shotgun with the back away from the tight end.",
    qb: GUN,
    backs: gunBack(-1),
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [270, 26, ["H"]], [385, 26, ["Z"]], [-S, 26], [-I, 4]],
  }),
  eleven("10", {
    name: "Twin Strong Gun",
    note: "Shotgun, two receivers each side with the back on the right of the quarterback. Y is the left slot.",
    qb: GUN,
    backs: gunBack(1),
    te: TE_PRO,
    spots: [[-W, 4, ["X"]], [385, 4, ["Z"]], [-230, 26, ["Y"]], [255, 26, ["H"]], [-I + 60, 26]],
  }),
  eleven("11", {
    name: "Empty Inverted Spread Twin",
    note: "Nobody in the backfield. On the right the slot is on the line with Z off it outside him and Y inside as a wing; X and the back are the twins left.",
    qb: GUN,
    backs: [],
    te: [[180, 26, ["Y"]], [-150, 4, ["label:U"]], [242, 46, ["label:V"]]],
    spots: [[-330, 4, ["X"]], [290, 4, ["H"]], [395, 26, ["Z"]], [-W, 26], [-225, 26]],
  }),
  eleven("11", {
    name: "Empty Spread Twin",
    note: "Nobody in the backfield. Z on the line outside the slot with Y inside as a wing; X and the back are the twins left.",
    qb: GUN,
    backs: [],
    te: [[190, 26, ["Y"]], [-150, 4, ["label:U"]], [242, 46, ["label:V"]]],
    spots: [[-330, 4, ["X"]], [294, 26, ["H"]], [W, 4, ["Z"]], [-W, 26], [-225, 26]],
  }),
  eleven("12", {
    name: "Bunch Trips Pro",
    note: "Two tight ends and Z bunched on the right, Y on the line at the point, X alone on the left.",
    qb: UNDER,
    backs: DOT,
    te: [[204, 4, ["Y"]], [162, 26, ["label:U"]], [-150, 4, ["label:V"]]],
    spots: [[-W, 4, ["X"]], [248, 26, ["Z"]], [-S, 26, ["H"]], [340, 26], [-I, 4]],
  }),
  eleven("21", {
    name: "Tackle Over",
    note: "Unbalanced line: both tackles right of the center, the tight end in the left tackle's spot, I backs.",
    qb: UNDER,
    backs: I_BACKS,
    line: TACKLE_OVER,
    te: [[-100, 4, ["Y"]], [200, 4, ["label:U"]], [250, 26, ["label:V"]]],
    spots: [[380, 4, ["X"]], [-300, 26, ["Z"]], [290, 26, ["H"]], [-380, 26], [-I, 26]],
  }),
  eleven("21", {
    name: "Tackle Over Twins",
    note: "Tackle over with both receivers on the heavy side.",
    qb: UNDER,
    backs: I_BACKS,
    line: TACKLE_OVER,
    te: [[-100, 4, ["Y"]], [200, 4, ["label:U"]], [250, 26, ["label:V"]]],
    spots: [[380, 4, ["X"]], [265, 26, ["Z"]], [-300, 26, ["H"]], [-380, 26], [-I, 26]],
  }),
  eleven("22", {
    name: "Four to One Side",
    note: "Tackle over with a second tight end outside the tackles: four blockers right of the center.",
    qb: UNDER,
    backs: I_BACKS,
    line: TACKLE_OVER,
    te: [[-100, 4, ["Y"]], [200, 4, ["label:U"]], [250, 26, ["label:V"]]],
    spots: [[350, 26, ["Z"]], [-300, 4, ["X"]], [-380, 26, ["H"]], [300, 26], [-I, 26]],
  }),
  eleven("23", {
    name: "Five to One Side",
    note: "Tackle over with a tight end and a wing outside the tackles: five blockers right of the center.",
    qb: UNDER,
    backs: I_BACKS,
    line: TACKLE_OVER,
    te: [[-100, 4, ["Y"]], [200, 4, ["label:U"]], [250, 26, ["label:V"]]],
    spots: [[-300, 4, ["X"]], [350, 26, ["Z"]], [-380, 26, ["H"]], [300, 26], [-I, 26]],
  }),
];

/**
 * The stock formations first, then Wes's 11-man ones. The order of the first eleven is relied on
 * (the photo and call readers fall back to the first name), so new ones are added at the end.
 */
export const LIBRARY: Formation[] = [
  BASE[0],
  mirror(BASE[0], "Trips Left", "Three receivers to the left — floods a third of the field fast."),
  ...BASE.slice(1),
  ...ELEVEN,
];

/** Every formation's name. The lists a coach picks from are `formationsFor(game)`. */
export const FORMATION_NAMES = LIBRARY.map((f) => f.name);

/**
 * The formations offered for a game: 11-man lists its own sets first, then the
 * stock ones; 5-on-5 and 7-on-7 keep to the stock ones (the others need a line).
 */
export function formationsFor(game: GameType): string[] {
  const stock = LIBRARY.filter((f) => !f.eleven).map((f) => f.name);
  return game === "11" ? [...LIBRARY.filter((f) => f.eleven).map((f) => f.name), ...stock] : stock;
}

/** The personnel group a formation is drawn for ("21" for Dallas Pro), when it has one. */
export const naturalPersonnel = (name: string): string | null => LIBRARY.find((f) => f.name === name)?.personnel ?? null;

/** True for a set drawn for 11-man only (the coach's own sets), so the pickers can group them. */
export const isElevenOnly = (name: string): boolean => !!LIBRARY.find((f) => f.name === name)?.eleven;

/** What the picker says under a formation. */
export const formationNote = (name: string): string => LIBRARY.find((f) => f.name === name)?.note ?? "";

/** One player in a built formation. */
export type Placed = { dx: number; dy: number; code: string; label?: string; role: "line" | "qb" | "rb" | "te" | "wr" };

// T belongs to the tackles, so a spare tight end is U, V or E.
const NEUTRAL = { rb: ["F", "B"], te: ["U", "V", "E"], wr: ["W", "A", "B"] };

/** 11-man line: 50 apart, so 36-wide tokens keep a clear gap. */
const LINE_SPOTS: [number, string][] = [
  [-100, "T"],
  [-50, "G"],
  [50, "G"],
  [100, "T"],
];
const LINE_NAMES: Record<number, string> = {
  [-150]: "Tackle over",
  [-100]: "Left tackle",
  [-50]: "Left guard",
  50: "Right guard",
  100: "Right tackle",
  150: "Tackle over",
};

/** Half a 36-wide token: a player on the line stands with his front edge on the LOS, not centred on it. */
export const ON_BALL = 18;

/**
 * Where a spot's depth puts the token: players on the line (within a few
 * units of it) sit with their front edge on the LOS, players just off it move
 * back by the same half token so their front edge is where their middle was,
 * and the backfield keeps its depth.
 */
export const seat = (dy: number) => (dy <= 12 ? ON_BALL : dy < 50 ? dy + ON_BALL : dy);
/** A quarterback under center stands clear of the center's token. */
const UNDER_CENTER = ON_BALL * 3 + 4;

/** A lineman on the field: today's labelled T/G circles, or the unlabelled squares older plays saved. */
export const isLineman = (p: { shape: string; label: string; name: string }) =>
  (p.shape === "square" && !p.label) || /\b(tackle|guard|lineman)\b/i.test(p.name);

/**
 * Lays out a formation as offsets from the ball. `code` is a position token
 * code ("X", "RB"…); extra players past the core letters get a neutral token
 * with their own `label`, as on the canvas.
 */
export function layoutFormation(game: GameType, personnelCode: string, name: string): Placed[] {
  const f = LIBRARY.find((x) => x.name === name) ?? LIBRARY[0];
  const p = PERSONNEL.find((x) => x.code === personnelCode) ?? PERSONNEL[0];
  const counts =
    game === "11" ? p : game === "7v7" ? { rb: 0, te: 0, wr: 5 } : { rb: f.five.backs, te: 0, wr: 3 - f.five.backs };
  const receiverSpots = game === "5v5" && f.five.spots ? f.five.spots : f.spots;

  const out: Placed[] = [{ dx: 0, dy: 0, code: "C", role: "line" }];
  // Left to right: tackle, guard, center, guard, tackle, with a gap between each so they read as five men.
  if (game === "11")
    for (const [dx, label] of f.line ?? LINE_SPOTS) out.push({ dx, dy: 0, code: "OL", label, role: "line" });
  out.push({ dx: f.qb[0], dy: f.qb[1], code: "QB", role: "qb" });

  const used = new Set<string>();
  const neutral = { ...NEUTRAL };
  // A preference is a token code ("X") or a plain lettered token ("label:F", a fullback).
  const claim = (prefs: string[], role: "rb" | "te" | "wr") => {
    const code = prefs.find((c) => !used.has(c));
    if (code) {
      used.add(code);
      return code.startsWith("label:") ? { code: "EXTRA", label: code.slice(6) } : { code };
    }
    const free = neutral[role].filter((l) => !used.has(`label:${l}`));
    const [label, ...rest] = free;
    neutral[role] = rest;
    if (label) used.add(`label:${label}`);
    return { code: "EXTRA", label: label ?? "" };
  };

  // Receivers fill in order; backs without a backfield spot split out with them.
  const wrQueue = [...receiverSpots];
  const nextWr = (): Spot => wrQueue.shift() ?? [0, 200];
  const splitOut = (): Spot => wrQueue.pop() ?? [0, 200];

  for (let i = 0; i < counts.rb; i++) {
    const own = f.backs[i];
    const spot = own ?? splitOut();
    out.push({ dx: spot[0], dy: spot[1], ...claim(own?.[2] ?? ["RB", "H"], "rb"), role: "rb" });
  }
  const teSpots = [...(f.te ?? TE_RIGHT)];
  for (let i = 0; i < counts.te; i++) {
    const own = teSpots.shift();
    const spot = own ?? nextWr();
    out.push({ dx: spot[0], dy: spot[1], ...claim(own?.[2] ?? ["Y", "H"], "te"), role: "te" });
  }
  for (let i = 0; i < counts.wr; i++) {
    const spot = nextWr();
    out.push({ dx: spot[0], dy: spot[1], ...claim(spot[2] ?? [], "wr"), role: "wr" });
  }
  return out.map((p) => ({ ...p, dy: p.role === "qb" ? Math.max(p.dy, UNDER_CENTER) : seat(p.dy) }));
}

/** Token for each placed player: the coach's position colors, or the canvas's plain line and extra tokens. */
export function tokenFor(p: Placed, tokens: TokenPreset[]): TokenPreset {
  if (p.code === "OL")
    return {
      code: "OL",
      label: p.label ?? "",
      title: LINE_NAMES[p.dx] ?? "Lineman",
      hint: "",
      shape: "circle",
      fill: "#FFFFFF",
      stroke: "#0B1524",
      textColor: "#0B1524",
      side: "offense",
    };
  if (p.code === "EXTRA")
    return {
      code: "EXTRA",
      label: p.label ?? "",
      title: p.role === "te" ? "Tight end" : p.role === "rb" ? "Back" : "Receiver",
      hint: "",
      shape: "circle",
      fill: "#FFFFFF",
      stroke: "#0B1524",
      textColor: "#0B1524",
      side: "offense",
    };
  return tokens.find((t) => t.code === p.code)!;
}

/** Where this formation puts its tailback, for a back the call adds. */
export function backSpot(name: string): { dx: number; dy: number } {
  const f = LIBRARY.find((x) => x.name === name) ?? LIBRARY[0];
  const [dx, dy] = f.backs[0] ?? [f.qb[0] + 56, f.qb[1]];
  return { dx, dy: seat(dy) };
}

/** Where the full formation lines up a token code (X wide left in Trips Right), for a player the call adds. */
export function letterSpot(name: string, code: string): { dx: number; dy: number } | null {
  const f = LIBRARY.find((x) => x.name === name) ?? LIBRARY[0];
  const spot = f.spots.find((s) => s[2]?.[0] === code);
  return spot ? { dx: spot[0], dy: seat(spot[1]) } : null;
}

export function describeFormation(game: GameType, personnelCode: string, name: string): string {
  const g = GAME_TYPES.find((x) => x.id === game)!.label;
  if (game !== "11") return `${g} ${name}`;
  return `${g} ${name}, ${personnelCode} personnel, with five linemen`;
}


/** "Trips Right" ↔ "Trips Left", keeping the coach's capitals. */
export function swapSides(text: string): string {
  return text.replace(/\b(right|left)\b/gi, (word) => {
    const to = word.toLowerCase() === "right" ? "left" : "right";
    if (word === word.toUpperCase()) return to.toUpperCase();
    return word[0] === word[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to;
  });
}

/** A formation turned left to right about the ball: every offset across the field changes sign. */
export const mirrorPlaced = (placed: Placed[]): Placed[] => placed.map((p) => ({ ...p, dx: -p.dx }));
