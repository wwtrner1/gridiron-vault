/**
 * The 11-man starter plays (Wes, 2026-12-18): his formations with the calls
 * from his own call sheet, drawn as real scenes.
 *
 * Every play is built with the Designer's own one-click code, so a starter is
 * exactly what a coach would get by clicking it together: the lineup comes
 * from the Formation library (`layoutFormation`), routes from the route tiles
 * (`quickPath`), blocks from the block tiles (`giveBlock`) and a line's blocks
 * from the blocking schemes (`applyScheme`). Lines are glued to their players
 * and wear their colors. No defense is drawn: the Coverage check, the Film
 * Room and Vs defense bring their own.
 *
 * Lettering is the app's: H is the tailback (Wes's T), F the fullback, S the
 * slot, Y the tight end, U and V the second and third tight ends.
 *
 * The call sheet gives names, not drawings, so the routes and blocks here are
 * the standard reading of each call. A coach edits them like any other play.
 */
import { fromOwner, lineFor, replaceLines } from "./assignLine";
import { applyScheme } from "./blockSchemes";
import { readField } from "./fieldRead";
import { layoutFormation, naturalPersonnel, tokenFor } from "./formations";
import { OFFENSE_TOKENS, makePlayer } from "./presets";
import { blockKind, giveBlock } from "./quickBlocks";
import { QUICK_ROUTES, leftSide, ownLines, quickPath, routeInk, unitsFor, type QuickRoute } from "./quickRoutes";
import { baseNode, uid, CANVAS_H, CANVAS_W, DEFAULT_STROKE } from "./types";
import type { PathNode, PlayerNode, Point, Scene, SceneNode, TextNode } from "./types";
import type { StarterSpec } from "./starters";

const LOS = 430;
const CX = CANVAS_W / 2;

const INK = "#0B1524";
const RUN = "#D24B3E";
const BALL = "#F2A63B";
const READ = "#0E9FBB";
/** The ball carrier's path is one weight heavier than a route, so it reads first among ten blocks. */
const CARRY = 4.4;

/* ------------------------------------------------------------------ the plan */

/** A spot from the ball and the line of scrimmage, in canvas units: +dy is behind the line, -dy downfield. */
type Spot = [dx: number, dy: number];
const at = ([dx, dy]: Spot): Point => ({ x: CX + dx, y: LOS + dy });

/**
 * One player's job. `on` is his letter (Q, H, F, S, X, Y, Z, U, V), C for the
 * center, or a lineman by where he stands for this play: PSG and PST are the
 * play-side guard and tackle, BSG and BST the backside ones.
 */
export type ElevenJob =
  /** A route tile (or one of the local ones below). `flip` breaks it the other way. */
  | { on: string; route: string; flip?: boolean }
  /** A block tile. */
  | { on: string; block: string; dir?: 1 | -1 }
  /** The ball carrier's path. `fake` draws it dashed: a fake, or the quarterback's keep on a read. */
  | { on: string; run: Spot[]; fake?: boolean }
  /** A block drawn by hand (a pull, a lead through a hole), named as the block tile `as` so every reader words it the same. */
  | { on: string; pull: Spot[]; as: string }
  /** The quarterback's rollout or boot: dotted, like the Marks stamp. */
  | { on: "Q"; roll: Spot[] }
  /** The exchange: a handoff from the quarterback to where the carrier takes it, or a pitch from `from`. */
  | { give: string; at?: Spot; from?: Spot; pitch?: boolean };

export type ElevenPlan = {
  /** Personnel code the formation is lined up in ("21", "11"). */
  code: string;
  /** The line's blocks: one of the Designer's schemes, or zone, base or pocket (below). `dir` 1 runs right. */
  scheme?: { id: string; dir: 1 | -1 };
  jobs: ElevenJob[];
  /** The quarterback's drop, where nobody stands behind him. */
  drop?: 3 | 5 | 7;
  /** The progression by letter; the first is the play's first read. */
  reads?: string[];
  /** Why it works, for the Starters preview. */
  why: string;
  /** Best against, for runs. Pass plays get theirs from the Coverage check. */
  best?: string;
};

/* -------------------------------------------------------------- local routes */

const R = (id: string, label: string, legs: [number, number][], more: Partial<QuickRoute> = {}): QuickRoute => ({ id, label, depth: "", legs, icon: "", ...more });

/**
 * Routes the tiles don't carry, in the tiles' own form ([across, depth] in
 * yards from the line, shaped for a player on the right). The backs' routes
 * release outside the tackle or through the A gap, so no line hides under a
 * lineman.
 */
const LOCAL: QuickRoute[] = [
  R("seam", "Seam", [[0, 16]]),
  R("fade", "Fade", [[2, 6], [3, 16]], { curve: true }),
  R("stick", "Stick", [[0, 6], [2, 5.5]]),
  R("hook", "Hook", [[0, 6], [-1, 5]]),
  R("arrow", "Arrow", [[1.5, 2], [6, 3]]),
  R("speedout", "Speed out", [[0, 5], [6.5, 5]]),
  R("in", "In", [[0, 5], [-10, 5]]),
  R("sail", "Sail", [[0, 10], [7, 14]]),
  R("cross", "Deep cross", [[0, 5], [-20, 13]]),
  R("shallow", "Shallow", [[-2, 2], [-24, 3.5]]),
  R("pop", "Pop", [[-1.5, 10]]),
  R("check", "Checkdown", [[-1.6, -3], [-1.37, 1.2], [-2.6, 4.2]]),
  R("shoot", "Shoot", [[7.5, -3], [15, 2]]),
  R("wideflat", "Flat", [[8, -3], [19, 2]]),
  R("angle", "Angle", [[5, -1], [6.5, 2], [2, 6.5]]),
  R("swing", "Swing", [[4, -0.6], [8, 0.8], [10.5, 3]], { curve: true, fromPlayer: true }),
  R("bwheel", "Wheel", [[7, -2], [12, 0.5], [13.3, 6], [13.5, 14]], { curve: true }),
  R("tbubble", "Bubble", [[3, -1], [7.5, -0.8]], { curve: true, fromPlayer: true }),
  R("slip", "Slip screen", [[2, -3.5], [5.5, -2]], { curve: true }),
];

const ROUTE: Record<string, QuickRoute> = Object.fromEntries([...QUICK_ROUTES, ...LOCAL].map((r) => [r.id, r]));

/* ----------------------------------------------------------------- the build */

const offense = (scene: Scene) => scene.nodes.filter((n): n is PlayerNode => n.kind === "player" && n.side === "offense");

/** The player a job names, read from the scene as it stands. */
function who(scene: Scene, key: string, dir: 1 | -1): PlayerNode | null {
  const f = readField(scene);
  const away = (p: PlayerNode) => Math.abs(p.x - f.ball) >= 4;
  const near = (a: PlayerNode, b: PlayerNode) => Math.abs(a.x - f.ball) - Math.abs(b.x - f.ball);
  const side = (s: 1 | -1) => f.ol.filter((p) => away(p) && s * (p.x - f.ball) > 0).sort(near);
  const play = side(dir);
  const back = side((-dir) as 1 | -1);
  switch (key) {
    case "C":
      return f.center;
    case "PSG":
      return play[0] ?? null;
    case "PST":
      return play[play.length - 1] ?? null;
    case "BSG":
      return back[0] ?? null;
    case "BST":
      return back[back.length - 1] ?? null;
    default:
      return offense(scene).find((p) => p.label === key && !f.ol.includes(p)) ?? null;
  }
}

type Draw = { ink: string; width: number; z: number };

/** The line's blocks for a scheme the Designer doesn't draw well with no defense on the field. */
function localScheme(scene: Scene, id: string, dir: 1 | -1, z: number): Scene {
  const f = readField(scene);
  const picks: [PlayerNode, string, 1 | -1][] = [];
  const sideOf = (p: PlayerNode): 1 | -1 | 0 => (Math.abs(p.x - f.ball) < 4 ? 0 : p.x < f.ball ? -1 : 1);
  const playSide = f.ol.filter((p) => sideOf(p) === dir).sort((a, b) => Math.abs(a.x - f.ball) - Math.abs(b.x - f.ball));
  switch (id) {
    // Inside zone: the center and play-side guard work a double team up to the backer, the backside cuts off.
    case "zone":
      for (const p of f.ol) {
        const s = sideOf(p);
        if (s === 0 || p === playSide[0]) picks.push([p, "combo", dir]);
        else if (s === dir) picks.push([p, "base", dir]);
        else picks.push([p, "scoop", dir]);
      }
      f.tes.forEach((p) => picks.push([p, "base", dir]));
      f.wide.forEach((p) => picks.push([p, "stalk", dir]));
      break;
    // Man blocking: everybody takes the man over him.
    case "base":
      f.ol.forEach((p) => picks.push([p, "base", dir]));
      f.tes.forEach((p) => picks.push([p, "base", dir]));
      f.wide.forEach((p) => picks.push([p, "stalk", dir]));
      break;
    // A pass pocket: every lineman sets back to his own side.
    case "pocket":
      f.ol.forEach((p) => picks.push([p, "pass-set", sideOf(p) || dir]));
      break;
  }
  let next = scene;
  for (const [player, block, d] of picks) {
    const p = next.nodes.find((n): n is PlayerNode => n.kind === "player" && n.id === player.id);
    const made = p && giveBlock(next, p, block, { ink: routeInk(p, INK), width: DEFAULT_STROKE, z: z++, dir: d });
    if (made) next = made.scene;
  }
  return next;
}

function free(from: Point, to: Point, name: string, o: Draw): PathNode {
  return {
    ...baseNode({ x: from.x, y: from.y, z: o.z, name }),
    kind: "path",
    points: [{ x: 0, y: 0 }, { x: to.x - from.x, y: to.y - from.y }],
    handles: {},
    style: "dashed",
    curve: "straight",
    startCap: "none",
    endCap: "arrow",
    stroke: o.ink,
    width: o.width,
    closed: false,
    fill: "none",
    fillOpacity: 0,
    fromId: null,
    toId: null,
  };
}

/** Half the boxed read number's size on the card, with a little air round it. */
const MARK = { w: 31, h: 18 };

/**
 * Where a read number may sit, as steps from the Marks stamp's own spot (30
 * units past the route's end). Every step is inside the stamp's reach, so a
 * click on the receiver with the Read number stamp still takes the number off.
 */
const MARK_STEPS: Spot[] = [[0, 0], [0, -24], [38, 0], [-38, 0], [34, -22], [-34, -22], [0, -42], [40, 14], [-40, 14]];

/** Does the segment from a to b pass through the box of half-size w by h centred on c? */
function crossesBox(a: Point, b: Point, c: Point, w: number, h: number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let from = 0;
  let to = 1;
  const edges: [number, number][] = [
    [-dx, a.x - (c.x - w)],
    [dx, c.x + w - a.x],
    [-dy, a.y - (c.y - h)],
    [dy, c.y + h - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > to) return false;
      from = Math.max(from, t);
    } else {
      if (t < from) return false;
      to = Math.min(to, t);
    }
  }
  return true;
}

/** How many lines, players and earlier numbers a read number at this spot would sit on. */
function crowding(scene: Scene, spot: Point, marks: Point[]): number {
  let hits = 0;
  for (const n of scene.nodes) {
    if (n.kind === "player") {
      if (Math.abs(n.x - spot.x) < MARK.w + 16 && Math.abs(n.y - spot.y) < MARK.h + 16) hits += 2;
    } else if (n.kind === "path") {
      for (let i = 1; i < n.points.length; i++) {
        const a = { x: n.x + n.points[i - 1].x, y: n.y + n.points[i - 1].y };
        const b = { x: n.x + n.points[i].x, y: n.y + n.points[i].y };
        if (crossesBox(a, b, spot, MARK.w, MARK.h)) {
          hits += 1;
          break;
        }
      }
    }
  }
  for (const m of marks) if (Math.abs(m.x - spot.x) < MARK.w * 2 && Math.abs(m.y - spot.y) < MARK.h * 2) hits += 2;
  return hits;
}

/** The boxed read number a starter carries beside a route's end, like the Marks stamp and the Ready-to-Go playbook. */
function readMark(spot: Point, n: number, z: number): TextNode {
  return {
    ...baseNode({ x: spot.x, y: spot.y, z, name: `Read ${n}` }),
    kind: "text",
    text: String(n),
    fontSize: 18,
    color: n === 1 ? READ : INK,
    weight: 700,
    align: "middle",
    boxed: true,
  };
}

/** The scene for an 11-man starter. */
export function elevenScene(spec: StarterSpec): Scene {
  const plan = spec.eleven;
  const group = uid("grp");
  const players: SceneNode[] = layoutFormation("11", plan?.code ?? "11", spec.formation).map((p, i) => ({
    ...makePlayer(tokenFor(p, OFFENSE_TOKENS), CX + p.dx, LOS + p.dy),
    groupId: group,
    z: 200 + i,
  }));
  let scene: Scene = { version: 2, view: "half", width: CANVAS_W, height: CANVAS_H, losY: LOS, pivot: null, nodes: players };
  if (!plan) return scene;

  const dir = plan.scheme?.dir ?? 1;
  if (plan.scheme) {
    const stock = applyScheme(scene, plan.scheme.id, { dir, fallbackInk: INK, width: DEFAULT_STROKE, z: 110 });
    scene = stock ? stock.scene : localScheme(scene, plan.scheme.id, dir, 110);
  }

  let z = 140;
  const carried = new Map<string, Point>();
  const set = (p: PlayerNode, path: PathNode) => {
    scene = replaceLines(scene, p, [path]);
  };
  for (const job of plan.jobs) {
    if ("give" in job) continue;
    const p = who(scene, job.on, dir);
    if (!p) continue;
    const letter = p.label || "Player";
    if ("route" in job) {
      const route = ROUTE[job.route];
      if (!route) continue;
      const mirror = job.flip ? !leftSide(p) : leftSide(p);
      set(p, quickPath(scene, route, p, { mirror, ink: routeInk(p, INK), width: DEFAULT_STROKE, z: z++ }));
    } else if ("block" in job) {
      const made = giveBlock(scene, p, job.block, { ink: routeInk(p, INK), width: DEFAULT_STROKE, z: z++, dir: job.dir ?? dir });
      if (made) scene = made.scene;
    } else if ("pull" in job) {
      const kind = blockKind(job.as);
      // A long pull in the ball carrier's red reads as the run itself, so a red player's pull is drawn in black.
      const own = routeInk(p, INK);
      const ink = own.toUpperCase() === RUN.toUpperCase() ? INK : own;
      set(p, lineFor(p, { name: `${letter} ${kind?.label ?? "Block"}`, points: fromOwner(p, job.pull.map(at)), curve: "spline", endCap: "tee" }, { ink, width: DEFAULT_STROKE, z: z++ }));
    } else if ("roll" in job) {
      const end = job.roll[job.roll.length - 1];
      const name = `Q rollout ${CX + end[0] >= p.x ? "right" : "left"}`;
      set(p, lineFor(p, { name, points: fromOwner(p, job.roll.map(at)), curve: "spline", style: "dotted" }, { ink: routeInk(p, INK), width: DEFAULT_STROKE, z: z++ }));
    } else {
      const spots = job.run.map(at);
      const name = job.fake ? (letter === "Q" ? "Q keep" : `${letter} fake`) : `${letter} run`;
      carried.set(p.id, spots[0]);
      set(p, lineFor(p, { name, points: fromOwner(p, spots), curve: "spline", style: job.fake ? "dashed" : "solid" }, { ink: RUN, width: job.fake ? DEFAULT_STROKE : CARRY, z: z++ }));
    }
  }

  const qb = who(scene, "Q", dir);
  if (qb && plan.drop && !ownLines(scene, qb).length) {
    const end = Math.min(CANVAS_H - 26, qb.y + plan.drop * unitsFor(scene).y);
    const drop = lineFor(qb, { name: `Q ${plan.drop}-step drop`, points: [{ x: 0, y: 0 }, { x: 0, y: end - qb.y }], style: "dotted" }, { ink: routeInk(qb, INK), width: DEFAULT_STROKE, z: z++ });
    scene = { ...scene, nodes: [...scene.nodes, drop] };
  }

  // The exchange goes in last, so a quarterback who keeps or boots still walks his own line when the play runs.
  for (const job of plan.jobs) {
    if (!("give" in job)) continue;
    const carrier = who(scene, job.give, dir);
    const mesh = job.at ? at(job.at) : carrier ? carried.get(carrier.id) : undefined;
    if (!carrier || !mesh) continue;
    const name = job.pitch ? "Pitch" : "Handoff";
    const o: Draw = { ink: BALL, width: 2.6, z: z++ };
    const line = job.from ? free(at(job.from), mesh, name, o) : qb ? lineFor(qb, { name, points: fromOwner(qb, [mesh]), style: "dashed" }, o) : null;
    if (line) scene = { ...scene, nodes: [...scene.nodes, line] };
  }

  // Read numbers past each route's end, at the nearest spot clear of the lines; the first read's route is the play's first read.
  const marks: Point[] = [];
  (plan.reads ?? []).forEach((key, i) => {
    const p = who(scene, key, dir);
    const line = p && ownLines(scene, p).find((l) => l.endCap !== "tee" && l.points.length > 1);
    if (!p || !line) return;
    if (i === 0) scene = { ...scene, nodes: scene.nodes.map((n) => (n.id === line.id ? { ...line, firstRead: true } : n)) };
    const last = line.points[line.points.length - 1];
    const home = { x: line.x + last.x, y: line.y + last.y - 30 };
    let spot = home;
    let least = Infinity;
    for (const [dx, dy] of MARK_STEPS) {
      const tried = { x: Math.min(CANVAS_W - 36, Math.max(36, home.x + dx)), y: Math.min(CANVAS_H - 24, Math.max(24, home.y + dy)) };
      const hits = crowding(scene, tried, marks);
      if (hits < least) {
        least = hits;
        spot = tried;
      }
      if (!hits) break;
    }
    marks.push(spot);
    scene = { ...scene, nodes: [...scene.nodes, readMark(spot, i + 1, 300 + i)] };
  });

  return scene;
}

/* ----------------------------------------------------------------- the plays */

const rt = (on: string, route: string, more: { flip?: boolean } = {}): ElevenJob => ({ on, route, ...more });
const bl = (on: string, block: string, dir?: 1 | -1): ElevenJob => ({ on, block, dir });
const run = (on: string, path: Spot[]): ElevenJob => ({ on, run: path });
const fake = (on: string, path: Spot[]): ElevenJob => ({ on, run: path, fake: true });
const pull = (on: string, as: string, path: Spot[]): ElevenJob => ({ on, pull: path, as });
const roll = (path: Spot[]): ElevenJob => ({ on: "Q", roll: path });
const give = (to: string, spot?: Spot): ElevenJob => ({ give: to, at: spot });
const toss = (to: string, spot?: Spot): ElevenJob => ({ give: to, at: spot, pitch: true });

const POCKET = { id: "pocket", dir: 1 } as const;

const E = (
  n: number,
  formation: string,
  play: string,
  playType: "run" | "pass",
  description: string,
  tags: string[],
  eleven: Omit<ElevenPlan, "code">,
): StarterSpec => {
  const code = naturalPersonnel(formation) ?? "11";
  return {
    n,
    name: `${formation} ${play}`,
    formation,
    playType,
    personnel: `${code} personnel`,
    description,
    tags: ["11-man", ...tags],
    isPublic: true,
    assigns: [],
    eleven: { code, ...eleven },
  };
};

export const STARTERS_11: StarterSpec[] = [
  /* --------------------------------------------------------------- Dallas Pro */
  E(57, "Dallas Pro", "Iso", "run", "Downhill at the right B gap. F leads on the backer and H follows him: one cut and go.", ["i-formation", "iso"], {
    scheme: { id: "base", dir: 1 },
    jobs: [pull("F", "lead", [[34, 62], [70, 24], [70, -42]]), run("H", [[26, 84], [64, 46], [80, 12], [84, -30], [98, -90]]), give("H")],
    why: "Every lineman gets a man and the fullback gets the last backer, so the tailback hits the hole behind a lead blocker with only the safety left to beat.",
    best: "Even fronts with a backer sitting over the B gap, short yardage, and any time you want to set a physical tone.",
  }),
  E(58, "Dallas Pro", "Power O", "run", "Off tackle to the tight end. The play side blocks down, F kicks out the end and the backside guard pulls through the hole.", ["i-formation", "power"], {
    scheme: { id: "power", dir: 1 },
    jobs: [
      pull("F", "kick-out", [[60, 88], [160, 62], [214, -8]]),
      pull("BSG", "pull-lead", [[-25, 41], [130, 41], [170, 24], [170, -56]]),
      run("H", [[26, 92], [110, 58], [170, 40], [188, 8], [190, -30], [202, -90]]),
      give("H"),
    ],
    why: "Down blocks give your line angles, the kick-out opens the alley, and the pulling guard puts one more blocker at the hole than the defense has defenders there.",
    best: "Fronts that slant inside or squeeze the edge. Once the end starts wrong-arming the fullback, come back with the toss or the play-action post.",
  }),
  E(59, "Dallas Pro", "Toss Sweep", "run", "Quick pitch to H around the tight end's side. The play-side guard and F lead him to the corner.", ["i-formation", "toss"], {
    scheme: { id: "pin-pull", dir: 1 },
    jobs: [
      pull("PSG", "pull-lead", [[75, 41], [176, 42], [204, -36]]),
      pull("F", "lead", [[110, 78], [204, 36], [236, -24]]),
      run("H", [[110, 128], [226, 70], [262, 0], [272, -80]]),
      toss("H", [80, 130]),
    ],
    why: "The pitch gets the ball to the edge faster than a handoff, and the reach blocks seal the pursuit inside, so the tailback turns the corner with two lead blockers in front of him.",
    best: "Defenses that pack the box between the tackles, and corners who play soft.",
  }),
  E(60, "Dallas Pro", "Play-Action Post", "pass", "Show Iso, then throw behind the backers. Z runs the post, X the dig under it, and Y slips to the flat.", ["i-formation", "play-action"], {
    scheme: POCKET,
    jobs: [fake("H", [[26, 84], [56, 44]]), rt("Z", "post"), rt("X", "dig"), rt("Y", "arrow"), bl("F", "pass-pro")],
    reads: ["Z", "X", "Y"],
    why: "The run fake pulls the backers and the safety toward the line, and the post lands in the space they just left.",
  }),

  /* ------------------------------------------------------------- Twins Nub I */
  E(61, "Twins Nub I", "Inside Zone", "run", "The line steps right as one. F leads through the B gap and H presses the A gap, then cuts off the first block that wins.", ["i-formation", "zone"], {
    scheme: { id: "zone", dir: 1 },
    jobs: [pull("F", "lead", [[40, 62], [73, 24], [76, -44]]), run("H", [[24, 90], [25, 30], [24, -30], [36, -90]]), give("H")],
    why: "Double teams move the down linemen off the ball and the back picks the crease, so the defense can't be right: fill one gap and he cuts to the next.",
    best: "Fast-flowing backers and any front you can move with a double team.",
  }),
  E(62, "Twins Nub I", "Stick", "pass", "Quick game to the twins. Z sits at six yards, F runs to the flat under him, and X takes the top off.", ["i-formation", "quick-game"], {
    scheme: POCKET,
    jobs: [rt("Z", "stick"), rt("X", "fade"), rt("F", "wideflat", { flip: true }), rt("Y", "hitch"), bl("H", "pass-pro")],
    reads: ["Z", "F", "X"],
    why: "The flat defender can't cover both the stick and the flat. Throw off him: if he widens with F, Z is sitting in the hole.",
  }),

  /* -------------------------------------------------------------- Twin Pro I */
  E(63, "Twin Pro I", "Zone Lead", "run", "Split backs. F leads through the right B gap and H takes the ball across the quarterback's face into the A gap.", ["split-backs", "zone"], {
    scheme: { id: "zone", dir: 1 },
    jobs: [pull("F", "lead", [[64, 44], [75, 22], [78, -44]]), run("H", [[-18, 46], [16, 36], [25, 16], [27, -30], [40, -90]]), give("H", [-18, 46])],
    why: "The defense has to respect both backs. One leads, one carries, and the zone double team gives the runner a soft spot to press.",
    best: "Balanced fronts and backers who are slow to fill.",
  }),
  E(64, "Twin Pro I", "Angle", "pass", "H widens like he's running to the flat, then angles back inside the backer. S clears the middle with the seam.", ["split-backs", "angle"], {
    scheme: POCKET,
    jobs: [rt("H", "angle"), rt("S", "seam"), rt("Z", "go"), rt("X", "slant"), bl("F", "pass-pro")],
    reads: ["H", "X", "S"],
    why: "A backer chasing a back to the flat can't stop and come back inside. The slant behind him is the answer if he sits.",
  }),

  /* --------------------------------------------------- Dallas Pro Pistol Right */
  E(65, "Dallas Pro Pistol Right", "Sprint Out", "pass", "The quarterback sprints right behind H's kick-out block and reads three levels: flat, out, comeback.", ["pistol", "sprint-out"], {
    scheme: { id: "outside-zone", dir: 1 },
    jobs: [roll([[40, 110], [170, 118]]), rt("Y", "speedout"), rt("Z", "comeback"), rt("F", "shoot"), bl("H", "kick-out", 1), rt("X", "drag")],
    reads: ["Y", "Z", "F"],
    why: "Moving the pocket cuts the field in half and gets the quarterback away from the rush. Three receivers at three depths on one side stretch the flat defender past what he can cover.",
  }),

  /* ---------------------------------------------------- Dallas Pro Pistol Left */
  E(66, "Dallas Pro Pistol Left", "Shallow Cross", "pass", "X runs the shallow under everything, Y digs over the top of him, and H swings away as the outlet.", ["pistol", "shallow"], {
    scheme: POCKET,
    jobs: [rt("X", "shallow"), rt("Y", "dig"), rt("Z", "go"), bl("F", "pass-pro"), rt("H", "swing", { flip: true })],
    reads: ["X", "Y", "H"],
    why: "The shallow and the dig put the middle backer in a high-low bind. Against man, the shallow runs away from his defender through traffic.",
  }),

  /* ------------------------------------------------------------- Twins Dallas */
  E(67, "Twins Dallas", "Trap", "run", "Quick hitter. The left guard pulls and traps the first man past the center, and H hits straight up the middle behind him.", ["single-back", "trap"], {
    scheme: { id: "trap", dir: 1 },
    jobs: [
      bl("C", "down", -1),
      bl("PSG", "climb"),
      pull("BSG", "trap", [[-25, 41], [46, 42], [74, 22], [76, -4]]),
      run("H", [[20, 92], [25, 26], [27, -30], [38, -90]]),
      give("H"),
    ],
    why: "You let the hardest-charging lineman run himself out of the play, then trap him from the side. The harder he rushes, the bigger the hole.",
    best: "Penetrating defensive tackles and teams that get upfield in a hurry on passing downs.",
  }),
  E(68, "Twins Dallas", "Double Slants", "pass", "Three-step drop. S and X both run slants and the quarterback throws off the inside backer.", ["single-back", "quick-game"], {
    scheme: POCKET,
    jobs: [rt("X", "slant"), rt("S", "slant"), rt("Y", "arrow"), rt("Z", "go"), rt("H", "check")],
    drop: 3,
    reads: ["S", "X", "Y"],
    why: "Two slants side by side put one defender between two receivers. Whichever one he takes, the other is open on rhythm.",
  }),

  /* --------------------------------------------------------------------- Trey */
  E(69, "Trey", "Stretch", "run", "Outside zone to the trips side. Everyone reaches right and H aims for the tight end's outside leg, then reads bounce, bang or bend.", ["single-back", "outside-zone"], {
    scheme: { id: "outside-zone", dir: 1 },
    jobs: [run("H", [[40, 100], [150, 64], [214, 14], [244, -70]]), give("H")],
    why: "The whole defense has to run sideways. The first defender who gets reached, or overruns it, is where the back cuts upfield.",
    best: "Defenses that are bigger than you are fast, and fronts that slant away from the tight end.",
  }),
  E(70, "Trey", "QB Sneak", "run", "Short yardage. Everybody fires out low, the quarterback follows the center and right guard, and H fills the other A gap behind them.", ["single-back", "sneak"], {
    scheme: { id: "base", dir: 1 },
    jobs: [run("Q", [[20, 40], [25, 14], [27, -46]]), pull("H", "lead", [[-24, 96], [-25, 40], [-27, -30]])],
    why: "The ball is already at the line and the quarterback goes on his own count, so the defense has no time to react to anything.",
    best: "A yard or less, especially when the defense spreads out to cover the trips.",
  }),

  /* -------------------------------------------------------------------- Twins */
  E(71, "Twins", "Levels", "pass", "Two in-breaking routes at two depths on the left: X at five yards, Y at ten. S runs the seam to hold the safety.", ["gun", "levels"], {
    scheme: POCKET,
    jobs: [rt("X", "in"), rt("Y", "dig"), rt("S", "seam"), rt("Z", "comeback"), rt("H", "check")],
    reads: ["X", "Y", "S"],
    why: "The inside backer has to pick a level. Jump the five-yard in and the dig is open behind him; sink under the dig and take the easy five.",
  }),

  /* ------------------------------------------------------------------- Spread */
  E(72, "Spread", "Curl Flat", "pass", "Z curls at twelve, S runs to the flat under him, and Y sits in the middle. One read: the flat defender.", ["gun", "curl-flat"], {
    scheme: POCKET,
    jobs: [rt("Z", "curl"), rt("S", "flat"), rt("Y", "hook"), rt("X", "curl"), rt("H", "check")],
    reads: ["Z", "S", "Y"],
    why: "One defender can't cover the curl and the flat at once. If he runs to the flat, throw the curl; if he sinks under the curl, throw the flat.",
  }),
  E(73, "Spread", "Window", "pass", "Everybody settles in a hole. Y and S hook up at six between the backers, X and Z curl at twelve outside.", ["gun", "hooks"], {
    scheme: POCKET,
    jobs: [rt("X", "curl"), rt("Z", "curl"), rt("S", "hook"), rt("Y", "hook"), rt("H", "check")],
    reads: ["Y", "S", "Z"],
    why: "Five receivers sitting in five windows are more than a zone has underneath defenders. The quarterback finds the open one and throws it on time.",
  }),

  /* --------------------------------------------------------- Twin Slot Pistol */
  E(74, "Twin Slot Pistol", "Stretch", "run", "Outside zone to the wing. Y reaches the end, the line runs left with him and H reads the first block that wins.", ["pistol", "outside-zone"], {
    scheme: { id: "outside-zone", dir: -1 },
    jobs: [bl("Y", "reach", -1), run("H", [[-40, 102], [-150, 76], [-212, 22], [-240, -70]]), give("H")],
    why: "The wing gives you an extra blocker at the point of attack, and the pistol lets the back run it either way from the same look.",
    best: "Fronts set to the twins, and ends who crash down hard.",
  }),
  E(75, "Twin Slot Pistol", "Counter OY", "run", "H takes a step left, then follows two pullers back right: the left guard kicks out, Y leads through the hole.", ["pistol", "counter"], {
    scheme: { id: "counter", dir: 1 },
    jobs: [
      bl("BST", "hinge"),
      pull("BSG", "pull-kick", [[-25, 40], [96, 40], [150, -20]]),
      pull("Y", "pull-lead", [[-90, 60], [0, 50], [90, 48], [124, 22], [118, -58]]),
      run("H", [[-26, 112], [40, 88], [118, 50], [132, 10], [134, -30], [146, -90]]),
      give("H", [40, 88]),
    ],
    why: "The first step moves the backers the wrong way and the down blocks pin them there. Two pullers then outnumber what is left at the point of attack.",
    best: "Fast-flowing backers. Call it after you have shown Stretch left a few times.",
  }),
  E(76, "Twin Slot Pistol", "Power O", "run", "Power to the wing. The left side blocks down, Y kicks out the end and the right guard pulls up through the hole.", ["pistol", "power"], {
    scheme: { id: "power", dir: -1 },
    jobs: [
      pull("Y", "kick-out", [[-170, 22], [-178, -14]]),
      pull("BSG", "pull-lead", [[25, 41], [-96, 41], [-124, 22], [-122, -56]]),
      run("H", [[-26, 100], [-100, 56], [-134, 18], [-138, -30], [-150, -90]]),
      give("H"),
    ],
    why: "Down, down, kick and lead: the oldest math in football. You get a double team at the point of attack and a guard on a backer.",
    best: "Any front with a soft edge to the wing side, and short yardage.",
  }),
  E(77, "Twin Slot Pistol", "Speed Option", "run", "The quarterback attacks the end's outside shoulder. If the end takes him, he pitches to H; if not, he keeps and turns up.", ["pistol", "option"], {
    scheme: { id: "outside-zone", dir: 1 },
    jobs: [
      run("Q", [[50, 80], [130, 54], [150, 10], [162, -50]]),
      run("H", [[80, 136], [200, 104], [304, 44], [322, -50]]),
      { give: "H", from: [136, 54], at: [200, 102], pitch: true },
    ],
    why: "You leave the end unblocked and make him wrong. Every other defender is accounted for, so one bad decision by one player is a big play.",
    best: "Ends who crash, man coverage (the corners have their backs turned) and blitz looks.",
  }),
  E(78, "Twin Slot Pistol", "Scissors", "pass", "S runs the corner and Z the post right behind him, crossing at twelve yards. H swings underneath as the outlet.", ["pistol", "scissors"], {
    scheme: POCKET,
    jobs: [rt("Z", "post"), rt("S", "corner"), rt("H", "swing"), rt("Y", "hook"), rt("X", "dig")],
    reads: ["S", "Z", "H"],
    why: "The two routes cross right in front of the deep defenders, so they either switch cleanly or both chase the same man. Against man it is a natural rub.",
  }),
  E(79, "Twin Slot Pistol", "Pop", "pass", "Stretch fake right, then a quick throw to Y straight up the seam behind the backers.", ["pistol", "play-action"], {
    scheme: { id: "outside-zone", dir: 1 },
    jobs: [fake("H", [[40, 102], [130, 72]]), rt("Y", "pop"), rt("X", "go"), rt("Z", "go"), rt("S", "arrow")],
    reads: ["Y", "S"],
    why: "Backers who step up to stop the stretch leave the seam empty, and the ball is out before the safety can close.",
  }),
  E(80, "Twin Slot Pistol", "Slant Flat", "pass", "Mirrored quick game. The outside receiver runs the slant and the inside man runs to the flat on both sides.", ["pistol", "quick-game"], {
    scheme: POCKET,
    jobs: [rt("Z", "slant"), rt("S", "arrow"), rt("X", "slant"), rt("Y", "arrow"), bl("H", "pass-pro")],
    reads: ["Z", "S", "X"],
    why: "The flat defender is wrong either way: widen with the flat and the slant is behind him, sit in the slant window and the flat is uncovered. Pick the better side before the snap.",
  }),

  /* ----------------------------------------------------- Twin Slot Strong Gun */
  E(81, "Twin Slot Strong Gun", "QB Power Read", "run", "H runs the sweep left across the quarterback's face. The quarterback reads the end: give if he stays home, keep behind the pulling guard if he chases.", ["gun", "read"], {
    scheme: { id: "power", dir: -1 },
    jobs: [
      pull("BSG", "pull-lead", [[25, 41], [-48, 42], [-70, 22], [-70, -56]]),
      bl("Y", "arc", -1),
      run("H", [[-30, 100], [-150, 88], [-234, 30], [-260, -60]]),
      fake("Q", [[-36, 58], [-74, 38], [-81, 10], [-82, -30], [-92, -80]]),
      give("H"),
    ],
    why: "The defense has to stop the sweep and the power on the same snap, and the quarterback makes the end wrong whichever one he picks.",
    best: "Ends who chase the sweep flat down the line, and teams that play man behind it.",
  }),
  E(82, "Twin Slot Strong Gun", "Verto", "pass", "Z runs off the corner with the go and S breaks out under him at five. X curls on the back side.", ["gun", "vertical-out"], {
    scheme: POCKET,
    jobs: [rt("Z", "go"), rt("S", "speedout"), rt("X", "curl"), rt("H", "check"), bl("Y", "pass-pro")],
    reads: ["S", "Z", "X"],
    why: "The go clears the sideline and the out breaks into the space the corner just left. If the corner sits on the out, the go is one on one.",
  }),
  E(83, "Twin Slot Strong Gun", "Double Post", "pass", "S and Z both run posts. The inside post holds the safety and the outside post breaks in behind him.", ["gun", "double-post"], {
    scheme: POCKET,
    jobs: [rt("Z", "post"), rt("S", "post"), rt("X", "dig"), rt("H", "shoot"), bl("Y", "pass-pro")],
    reads: ["S", "Z", "H"],
    why: "One deep safety can't cover two posts. Whichever one he takes, throw the other.",
  }),

  /* ------------------------------------------------------- Twin Slot Weak Gun */
  E(84, "Twin Slot Weak Gun", "Scat", "pass", "H swings to the left flat right now and Y sticks at six yards behind him. X runs off the corner.", ["gun", "quick-game"], {
    scheme: POCKET,
    jobs: [rt("H", "swing"), rt("Y", "stick"), rt("X", "go"), rt("S", "hitch"), rt("Z", "hitch")],
    reads: ["Y", "H", "S"],
    why: "The back gets to the flat faster than a backer can widen with him, which opens the stick. It is a five-yard throw that beats the blitz.",
  }),
  E(85, "Twin Slot Weak Gun", "Smash", "pass", "Hitch outside, corner over the top, on both sides. Read the cornerback: if he sits, throw the corner; if he sinks, throw the hitch.", ["gun", "smash"], {
    scheme: POCKET,
    jobs: [rt("Z", "hitch"), rt("S", "corner"), rt("X", "hitch"), rt("Y", "corner"), rt("H", "check")],
    reads: ["S", "Z", "H"],
    why: "A high-low on the corner. He can't be at five yards and at eighteen at the same time.",
  }),

  /* ------------------------------------------------------- Slot Spread Pistol */
  E(86, "Slot Spread Pistol", "Split Zone", "run", "Inside zone right, with Y slicing back across the formation to cut off the backside end.", ["pistol", "zone"], {
    scheme: { id: "zone", dir: 1 },
    jobs: [pull("Y", "slice", [[110, 41], [-90, 41], [-136, 6]]), run("H", [[22, 98], [25, 28], [26, -30], [38, -90]]), give("H")],
    why: "The slice block seals the one defender zone leaves unblocked, and it opens a cutback lane right behind it when the backers overrun the play.",
    best: "Backside ends who chase the zone down from behind.",
  }),
  E(87, "Slot Spread Pistol", "Bench", "pass", "X and Z both break to the sideline at eleven yards. S runs the seam to hold the safety in the middle.", ["pistol", "outs"], {
    scheme: POCKET,
    jobs: [rt("X", "deepout"), rt("Z", "deepout"), rt("S", "seam"), rt("Y", "hook"), rt("H", "check")],
    reads: ["X", "Z", "Y"],
    why: "A deep out is the longest throw for a zone corner to break on. With the seam holding the safety, the receiver has the whole sideline.",
  }),

  /* --------------------------------------------------- Slot Spread Strong Gun */
  E(88, "Slot Spread Strong Gun", "Mesh", "pass", "X and Y cross shoulder to shoulder at four yards. Z runs the corner over the top and H swings out.", ["gun", "mesh"], {
    scheme: POCKET,
    jobs: [rt("X", "shallow"), rt("Y", "drag"), rt("Z", "corner"), rt("S", "hook"), rt("H", "swing")],
    reads: ["X", "Y", "S"],
    why: "Against man the two crossers rub their defenders off on each other. Against zone they settle in the first open window.",
  }),
  E(89, "Slot Spread Strong Gun", "Hitch", "pass", "Everybody runs a five-yard hitch. Take the softest cushion before the snap and throw it on the third step.", ["gun", "quick-game"], {
    scheme: POCKET,
    jobs: [rt("X", "hitch"), rt("Z", "hitch"), rt("S", "hitch"), rt("Y", "hitch"), rt("H", "check")],
    reads: ["Z", "S", "X"],
    why: "It is the answer to off coverage: a free five yards, and a missed tackle makes it fifteen.",
  }),

  /* ------------------------------------------------------------ Trey Weak Gun */
  E(90, "Trey Weak Gun", "Dart", "run", "The right tackle pulls and leads through the left B gap. H takes the ball downhill right behind him.", ["gun", "dart"], {
    scheme: { id: "base", dir: -1 },
    jobs: [
      pull("BST", "pull-lead", [[70, 41], [-50, 42], [-72, 22], [-74, -56]]),
      run("H", [[-46, 62], [-27, 26], [-24, -30], [-12, -90]]),
      give("H", [-46, 64]),
    ],
    why: "It looks like pass protection for a count, then the tackle shows up as a lead blocker where the defense isn't expecting one.",
    best: "Teams that rush upfield on passing downs, and backers who read the guards.",
  }),
  E(91, "Trey Weak Gun", "Zone Read", "run", "Inside zone right with the backside end left unblocked. The quarterback reads him: give if he stays, keep around the left side if he chases.", ["gun", "read"], {
    scheme: { id: "zone", dir: 1 },
    jobs: [
      run("H", [[-34, 58], [0, 44], [24, 24], [27, -30], [40, -90]]),
      fake("Q", [[-40, 62], [-126, 44], [-150, -50]]),
      give("H", [-22, 50]),
    ],
    why: "You block ten with ten and read the eleventh. The end can't be right, and the defense has to play the quarterback as a runner on every snap after.",
    best: "Ends who crash on the back. If they sit, hand it off all night.",
  }),
  E(92, "Trey Weak Gun", "Verto Double", "pass", "Both outside receivers run go routes. S breaks out at five under Z, and H shoots to the left flat.", ["gun", "vertical-out"], {
    scheme: POCKET,
    jobs: [rt("Z", "go"), rt("S", "speedout"), rt("X", "go"), rt("H", "shoot"), rt("Y", "hook")],
    reads: ["S", "H", "Y"],
    why: "Two go routes push both corners and both safeties deep, which leaves the underneath defenders alone on the out and the back.",
  }),
  E(93, "Trey Weak Gun", "T Wheel", "pass", "H runs to the flat and turns it up the left sideline. X's post takes the corner inside with him.", ["gun", "wheel"], {
    scheme: POCKET,
    jobs: [rt("H", "bwheel"), rt("X", "post"), rt("Y", "dig"), rt("S", "seam"), rt("Z", "comeback")],
    reads: ["H", "X", "Y"],
    why: "The post clears the sideline, and a backer is left to run with your tailback forty yards downfield. Take that matchup every time.",
  }),

  /* ---------------------------------------------------------- Twin Strong Gun */
  E(94, "Twin Strong Gun", "Draw", "run", "Show pass. The line sets, the receivers run off the coverage and H takes a delayed handoff up the middle.", ["gun", "draw"], {
    scheme: { id: "draw", dir: 1 },
    jobs: [rt("X", "go"), rt("Z", "go"), rt("Y", "seam"), rt("S", "seam"), run("H", [[42, 74], [25, 26], [24, -30], [36, -90]]), give("H")],
    why: "Pass rushers run themselves past the play and the backers drop into coverage, so the back has blockers set and grass in front of him.",
    best: "Long yardage, and any rush that gets upfield without watching the back.",
  }),
  E(95, "Twin Strong Gun", "Four Verticals", "pass", "Four receivers straight up the field: two outside the numbers, two up the seams. H checks down underneath.", ["gun", "verticals"], {
    scheme: POCKET,
    jobs: [rt("X", "go"), rt("Z", "go"), rt("Y", "seam"), rt("S", "seam"), rt("H", "check")],
    reads: ["S", "Y", "H"],
    why: "Four deep routes against three deep defenders. Read the middle safety and throw the seam he leaves.",
  }),
  E(96, "Twin Strong Gun", "T Bubble", "pass", "H bubbles to the twins side right now. S and Z block the men over them and H catches it running.", ["gun", "screen"], {
    scheme: POCKET,
    jobs: [rt("H", "tbubble"), bl("S", "stalk"), bl("Z", "stalk"), rt("X", "hitch"), rt("Y", "hitch")],
    reads: ["H"],
    why: "It is a long handoff: three of yours on two of theirs on the perimeter. Throw it any time they don't cover down on the slot.",
  }),
  E(97, "Twin Strong Gun", "T Slip", "pass", "Slip screen. The line sets for a count, the right guard and tackle release and H slips outside them for the ball.", ["gun", "screen"], {
    scheme: { id: "screen", dir: 1 },
    jobs: [rt("H", "slip"), rt("S", "go"), rt("Z", "go"), rt("X", "go"), rt("Y", "hitch")],
    reads: ["H"],
    why: "The harder they rush, the better it gets. The rushers are behind the ball and your linemen are out in front on defensive backs.",
  }),

  /* ------------------------------------------------ Empty Inverted Spread Twin */
  E(98, "Empty Inverted Spread Twin", "Cross", "pass", "Empty backfield. Y runs the deep cross from right to left behind the backers while both outside receivers clear with go routes.", ["empty", "cross"], {
    scheme: POCKET,
    jobs: [rt("Y", "cross"), rt("X", "go"), rt("H", "hitch"), rt("S", "hook"), rt("Z", "go")],
    reads: ["Y", "H", "S"],
    why: "Empty spreads the backers out by alignment, so the crosser runs through open space instead of traffic. Against man he runs away from his defender.",
  }),

  /* --------------------------------------------------------- Empty Spread Twin */
  E(99, "Empty Spread Twin", "QB Draw", "run", "Empty backfield. The quarterback takes one step back like it's a pass, then follows the center up the middle.", ["empty", "draw"], {
    scheme: { id: "draw", dir: 1 },
    jobs: [rt("X", "go"), rt("Z", "go"), rt("H", "seam"), rt("Y", "seam"), rt("S", "seam"), run("Q", [[0, 100], [18, 56], [25, 22], [27, -30], [38, -90]])],
    why: "Five receivers take five defenders out of the box, so you have a blocker for everyone left and the quarterback is the extra runner.",
    best: "Man coverage with no spy, and any defense that empties the box against five wide.",
  }),

  /* ---------------------------------------------------------- Bunch Trips Pro */
  E(100, "Bunch Trips Pro", "Counter OU", "run", "Counter away from the bunch. H steps right, then follows the right guard's kick-out and U's lead block back to the left.", ["bunch", "counter"], {
    scheme: { id: "counter", dir: -1 },
    jobs: [
      bl("BST", "hinge"),
      bl("Y", "base"),
      pull("BSG", "pull-kick", [[25, 40], [-96, 40], [-150, -20]]),
      pull("U", "pull-lead", [[110, 62], [0, 50], [-90, 48], [-124, 22], [-118, -58]]),
      run("H", [[26, 112], [-40, 88], [-118, 50], [-132, 10], [-134, -30], [-146, -90]]),
      give("H", [-40, 88]),
    ],
    why: "The bunch pulls the defense's eyes and bodies to the right. The counter step holds them there while two pullers get to the open side.",
    best: "Defenses that rotate hard to the bunch.",
  }),
  E(101, "Bunch Trips Pro", "Sail", "pass", "Three levels out of the bunch: Y runs the go, Z the sail at twelve and U the flat.", ["bunch", "flood"], {
    scheme: POCKET,
    jobs: [rt("Y", "go"), rt("Z", "sail"), rt("U", "flat"), rt("X", "dig"), bl("H", "pass-pro")],
    reads: ["Z", "U", "X"],
    why: "The bunch release makes it hard for defenders to sort out who has whom, and three receivers at three depths flood one side of a zone.",
  }),
  E(102, "Bunch Trips Pro", "Naked", "pass", "Stretch fake left, then the quarterback boots back right with nobody blocking for him. U is in the flat, Z on the sail, X crossing from the back side.", ["bunch", "boot"], {
    scheme: { id: "outside-zone", dir: -1 },
    jobs: [fake("H", [[-40, 100], [-140, 72]]), roll([[-26, 86], [50, 114], [190, 102]]), rt("U", "flat"), rt("Z", "sail"), rt("X", "cross")],
    reads: ["U", "Z", "X"],
    why: "The whole defense runs with the stretch fake. The quarterback comes out the other way with a run-pass option and three receivers moving with him.",
  }),

  /* -------------------------------------------------------------- Tackle Over */
  E(103, "Tackle Over", "Power", "run", "Unbalanced right with both tackles on one side. Down blocks, the left guard kicks out and F leads H off tackle.", ["unbalanced", "power"], {
    scheme: { id: "power", dir: 1 },
    jobs: [
      pull("BSG", "pull-kick", [[-25, 41], [160, 42], [206, -18]]),
      pull("F", "lead", [[70, 84], [150, 54], [180, 20], [178, -52]]),
      run("H", [[26, 98], [130, 70], [190, 34], [194, -30], [206, -90]]),
      give("H"),
    ],
    why: "An extra tackle at the point of attack means the defense is outnumbered unless it shifts. If it doesn't adjust, run it until it does.",
    best: "Defenses that line up on the ball instead of on the formation.",
  }),

  /* -------------------------------------------------------- Tackle Over Twins */
  E(104, "Tackle Over Twins", "Toss Strong", "run", "Toss to the three-man side. The whole line reaches right and F leads H into the alley inside the twins.", ["unbalanced", "toss"], {
    scheme: { id: "outside-zone", dir: 1 },
    jobs: [
      pull("F", "lead", [[90, 84], [178, 46], [202, 0], [204, -38]]),
      run("H", [[100, 132], [192, 88], [226, 12], [232, -80]]),
      toss("H", [84, 134]),
    ],
    why: "Two tackles and two receivers on the same side give you more blockers there than a balanced defense has defenders.",
    best: "A defense that stays balanced against the unbalanced line.",
  }),

  /* -------------------------------------------------------- Four to One Side */
  E(105, "Four to One Side", "Iso Strong", "run", "Heavy right: two tackles and a tight end. F leads through the B gap and H follows him downhill.", ["unbalanced", "iso"], {
    scheme: { id: "base", dir: 1 },
    jobs: [pull("F", "lead", [[34, 62], [70, 24], [70, -42]]), run("H", [[26, 84], [64, 46], [80, 12], [84, -30], [98, -90]]), give("H")],
    why: "Four big bodies to one side make the defense move people over, and the iso hits before they finish adjusting.",
    best: "Short yardage and goal line.",
  }),

  /* -------------------------------------------------------- Five to One Side */
  E(106, "Five to One Side", "Boot Weak", "pass", "Everything looks like a run to the heavy side. The quarterback fakes to H and boots left, with Y on the sail, U dragging across and F in the flat.", ["unbalanced", "boot"], {
    scheme: { id: "outside-zone", dir: 1 },
    jobs: [fake("H", [[26, 98], [104, 64]]), roll([[26, 86], [-50, 114], [-190, 102]]), rt("Y", "sail"), rt("U", "drag"), rt("F", "shoot", { flip: true })],
    reads: ["Y", "U", "F"],
    why: "Five blockers to one side pull the whole defense that way. Nobody is left on the weak side to cover three receivers coming back.",
  }),
];
