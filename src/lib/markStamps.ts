import { linesOf } from "./assignments";
import { toWorld } from "./geometry";
import { ownLines, routeInk, unitsFor } from "./quickRoutes";
import { baseNode, CANVAS_H, CANVAS_W, uid } from "./types";
import type { PathNode, PlayerNode, Point, Scene, SceneNode, ShapeNode, TextNode } from "./types";

/**
 * The Designer's stamps (2026-12-05): the same marks the Film Room lays over a
 * lesson (a spotlight, the quarterback's vision cone, a callout, read numbers,
 * the target), drawn by hand-free one-click tiles so a coach can put them on a
 * printed play, plus the no-go area and the quarterback's own moves (3-, 5- and
 * 7-step drops and a rollout either way). They are our own drawings made of the
 * scene's ordinary nodes (an ellipse, a closed line, a label), so every reader
 * that already handles those (print, export, wristbands, undo, copy and paste)
 * handles a stamp, and a stamp is never mistaken for a route: the closed lines
 * and shapes are not routes to any reader, and a quarterback move carries its
 * name (`isQbMove`) so the play's route summary leaves it out.
 *
 * Pure, and written for the offense-up frame: `routeLibrary.ts` runs it on
 * `upright(scene)` and turns the result back, like every other tile. `flip`
 * says the coach's screen is the turned one, so "rollout right" still goes
 * right on the screen the coach is looking at.
 */

export type MarkId = "spotlight" | "cone" | "callout" | "read" | "target" | "nogo" | "drop3" | "drop5" | "drop7" | "rollR" | "rollL";

export type Mark = {
  id: MarkId;
  label: string;
  /** A stroke drawing in the tile's 56 by 44 box. */
  icon: string;
  /** Said when the tile is loaded with nobody picked. */
  hint: string;
  /** Shown under the name. */
  depth?: string;
};

/** The Film Room's mark colors, written here so the Designer's first download doesn't carry the lesson code (a test holds them equal). */
export const MARK_COLOR = { gold: "#F2B705", cyan: "#3FD3EE", red: "#D24B3E", navy: "#0B1524" };

export const MARKS: Mark[] = [
  { id: "spotlight", label: "Spotlight", icon: "M10 22 a18 12 0 1 0 36 0 a18 12 0 1 0 -36 0 M24 22 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0", hint: "Click a player to light him, or click the field to put a spotlight there." },
  { id: "cone", label: "Vision cone", icon: "M10 22 L48 8 L48 36 Z M7 22 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0", hint: "Click the quarterback for his vision cone. It points at the first read, or downfield." },
  { id: "callout", label: "Callout", icon: "M8 8 h40 a4 4 0 0 1 4 4 v8 a4 4 0 0 1 -4 4 h-16 l-5 9 l-2 -9 h-17 a4 4 0 0 1 -4 -4 v-8 a4 4 0 0 1 4 -4 z", hint: "Click a player to tag him, or click the field. Double-click the tag to change its words." },
  { id: "read", label: "Read number", icon: "M16 22 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0 M24 18 L28 14 L28 30", hint: "Click a receiver to number the end of his route 1, 2, 3 in order. Click him again to take it off." },
  { id: "target", label: "Target", icon: "M14 22 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0 M25 22 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0", hint: "Click the receiver the ball goes to, or click the field, to mark where it lands." },
  { id: "nogo", label: "No-go", icon: "M10 22 a18 14 0 1 0 36 0 a18 14 0 1 0 -36 0 M21 14 L35 30 M35 14 L21 30", hint: "Click a spot, or a player, to shade an area the ball must stay out of." },
  { id: "drop3", label: "3-step drop", depth: "3 yds", icon: "M28 8 L28 24 M22 19 L28 26 L34 19", hint: "Click the quarterback, or anywhere on the field: his 3-step drop is drawn." },
  { id: "drop5", label: "5-step drop", depth: "5 yds", icon: "M28 6 L28 30 M22 25 L28 32 L34 25", hint: "Click the quarterback, or anywhere on the field: his 5-step drop is drawn." },
  { id: "drop7", label: "7-step drop", depth: "7 yds", icon: "M28 4 L28 38 M22 33 L28 40 L34 33", hint: "Click the quarterback, or anywhere on the field: his 7-step drop is drawn." },
  { id: "rollR", label: "Rollout right", icon: "M10 10 Q32 10 46 30 M38 30 L46 30 L44 22", hint: "Click the quarterback, or anywhere on the field: he rolls out to the right." },
  { id: "rollL", label: "Rollout left", icon: "M46 10 Q24 10 10 30 M18 30 L10 30 L12 22", hint: "Click the quarterback, or anywhere on the field: he rolls out to the left." },
];

export const markOf = (id: string) => MARKS.find((m) => m.id === id);

type Done = { scene: Scene; ids: string[]; message: string } | { error: string };

const STEPS: Partial<Record<MarkId, number>> = { drop3: 3, drop5: 5, drop7: 7 };

/** The quarterback's own moves carry these names, so a reader can tell a drop from a route. */
const QB_MOVE = /^Q (3|5|7)-step drop$|^Q rollout (right|left)$/;
export const isQbMove = (line: { name?: string }) => QB_MOVE.test(line.name ?? "");

const isQ = (p: PlayerNode) => p.side === "offense" && (p.label.trim().toUpperCase() === "Q" || /quarterback/i.test(p.name));
const live = (scene: Scene) => scene.nodes.filter((n): n is PlayerNode => n.kind === "player" && !n.hidden && !n.ghostOf);
const who = (p: PlayerNode) => p.label.trim() || p.name || "the player";
const list = (ps: PlayerNode[]) => ps.map(who).join(", ");
const inside = (p: Point): Point => ({ x: Math.min(CANVAS_W - 26, Math.max(26, p.x)), y: Math.min(CANVAS_H - 26, Math.max(26, p.y)) });

function ellipse(at: Point, w: number, h: number, o: { name: string; z: number; color: string; fill: number; width: number; dash?: ShapeNode["dash"]; groupId?: string | null }): ShapeNode {
  return {
    ...baseNode({ x: at.x, y: at.y, z: o.z, name: o.name, groupId: o.groupId ?? null }),
    kind: "shape",
    shapeType: "ellipse",
    w,
    h,
    sides: 5,
    fill: o.color,
    fillOpacity: o.fill,
    stroke: o.color,
    width: o.width,
    dash: o.dash ?? "solid",
    radius: 6,
  };
}

function label(at: Point, text: string, o: { name: string; z: number; color: string; size: number; boxed?: boolean; groupId?: string | null }): TextNode {
  return {
    ...baseNode({ x: at.x, y: at.y, z: o.z, name: o.name, groupId: o.groupId ?? null }),
    kind: "text",
    text,
    fontSize: o.size,
    color: o.color,
    weight: 800,
    align: "middle",
    boxed: !!o.boxed,
  };
}

/** Puts `ids` under everything else (the Layers list's Send to back), keeping their order among themselves. */
function behind(nodes: SceneNode[], ids: string[]): SceneNode[] {
  const rest = nodes.filter((n) => !ids.includes(n.id));
  const floor = rest.reduce((m, n) => Math.min(m, n.z), Infinity);
  const base = (Number.isFinite(floor) ? floor : 0) - ids.length;
  return nodes.map((n) => (ids.includes(n.id) ? { ...n, z: base + ids.indexOf(n.id) } : n));
}

/** Takes off the stamps of one kind that sit within `reach` of a spot, with the rest of their group, so stamping twice replaces rather than piles up. */
function without(scene: Scene, named: RegExp, at: Point, reach: number): SceneNode[] {
  const gone = new Set<string>();
  for (const n of scene.nodes) if ((n.kind === "shape" || n.kind === "text") && named.test(n.name) && Math.hypot(n.x - at.x, n.y - at.y) <= reach) gone.add(n.id);
  const groups = new Set(scene.nodes.filter((n) => gone.has(n.id) && n.groupId).map((n) => n.groupId));
  return scene.nodes.filter((n) => !gone.has(n.id) && !(n.groupId && groups.has(n.groupId)));
}

/** Where a player's own route ends (a block's T-end isn't a route's end), in field coordinates. */
function routeEnd(scene: Scene, p: PlayerNode): Point | null {
  const line = linesOf(scene, p).find((l) => l.style !== "motion" && l.endCap !== "tee" && l.points.length > 1 && !isQbMove(l));
  if (!line) return null;
  return toWorld(line, line.points[line.points.length - 1]);
}

function spotlight(at: Point, size: number, name: string, z: number): ShapeNode {
  const d = size * 2.7;
  return ellipse(at, d, d, { name, z, color: MARK_COLOR.gold, fill: 0.2, width: 3.4, dash: "dashed" });
}

/** The cone from a player toward what he is looking at: a closed, filled line, so no reader counts it as a route. */
function cone(scene: Scene, from: PlayerNode, qb: PlayerNode | null, z: number): { node: PathNode; toward: string } {
  const u = unitsFor(scene);
  let aim: Point | null = null;
  let toward = "downfield";
  if (from.side === "defense") {
    aim = qb ? { x: qb.x, y: qb.y } : { x: from.x, y: scene.losY };
    toward = qb ? "the quarterback" : "the ball";
  } else {
    const first = scene.nodes.find((n): n is PathNode => n.kind === "path" && !!n.firstRead && !n.hidden && n.points.length > 1);
    if (first) {
      aim = toWorld(first, first.points[first.points.length - 1]);
      toward = "the first read";
    }
  }
  const far = aim ? Math.hypot(aim.x - from.x, aim.y - from.y) : 0;
  if (!aim || far < 24) {
    aim = { x: from.x, y: from.y - 10 * u.y };
    toward = "downfield";
  }
  const angle = Math.atan2(aim.y - from.y, aim.x - from.x);
  const length = Math.max(Math.hypot(aim.x - from.x, aim.y - from.y) * 1.1, 6 * u.y);
  const half = 0.2;
  const tip = (sign: 1 | -1): Point => {
    const along = length;
    const across = sign * length * Math.tan(half);
    return { x: along * Math.cos(angle) - across * Math.sin(angle), y: along * Math.sin(angle) + across * Math.cos(angle) };
  };
  const node: PathNode = {
    ...baseNode({ x: from.x, y: from.y, z, name: `Vision cone from ${who(from)}` }),
    kind: "path",
    points: [{ x: 0, y: 0 }, tip(-1), tip(1)],
    handles: {},
    style: "solid",
    curve: "straight",
    startCap: "none",
    endCap: "none",
    stroke: MARK_COLOR.cyan,
    width: 2.4,
    closed: true,
    fill: MARK_COLOR.cyan,
    fillOpacity: 0.22,
    fromId: null,
    toId: null,
  };
  return { node, toward };
}

/** The quarterback's drop or rollout: a dotted line from him, assigned to him, replacing his earlier route. */
function quarterbackMove(scene: Scene, id: MarkId, picked: PlayerNode[], ink: string, width: number, z: number, flip: boolean): Done {
  const qb = picked.find(isQ) ?? live(scene).find(isQ);
  if (!qb) return { error: "There's no quarterback (Q) on the field. Add one from the Players section first." };
  const u = unitsFor(scene);
  const steps = STEPS[id];
  let points: Point[];
  let name: string;
  if (steps) {
    const end = Math.min(CANVAS_H - 26, qb.y + steps * u.y);
    if (end - qb.y < 8) return { error: "Q is too close to the bottom of the card to drop back that far. Move him up first." };
    points = [{ x: 0, y: 0 }, { x: 0, y: end - qb.y }];
    name = `Q ${steps}-step drop`;
  } else {
    // Right and left are the coach's screen; the work is done upright, so a turned card swaps them.
    const dir = (id === "rollR" ? 1 : -1) * (flip ? -1 : 1);
    const across = (yards: number) => Math.min(CANVAS_W - 16 - qb.x, Math.max(16 - qb.x, dir * yards * u.x));
    const back = (yards: number) => Math.min(CANVAS_H - 26 - qb.y, yards * u.y);
    points = [{ x: 0, y: 0 }, { x: across(4), y: back(2) }, { x: across(9), y: back(1.6) }];
    name = `Q rollout ${id === "rollR" ? "right" : "left"}`;
  }
  const node: PathNode = {
    ...baseNode({ x: qb.x, y: qb.y, z, name }),
    kind: "path",
    points,
    handles: {},
    style: "dotted",
    curve: steps ? "straight" : "spline",
    startCap: "none",
    endCap: "arrow",
    stroke: routeInk(qb, ink),
    width,
    closed: false,
    fill: "none",
    fillOpacity: 0,
    fromId: null,
    toId: null,
    assignOf: qb.id,
  };
  const said = name.replace(/^Q /, "");
  const gone = new Set(ownLines(scene, qb).map((n) => n.id));
  const kept = scene.nodes.filter((n) => !gone.has(n.id));
  return { scene: { ...scene, nodes: [...kept, node] }, ids: [node.id], message: `${said[0].toUpperCase()}${said.slice(1)} for ${who(qb)}. Drag its points to change it.` };
}

/** The numbers already on the field: the read badges coaches (and the Film Room) put at a route's end. */
const READ_NAME = /^Read (\d)$/;
const numbered = (scene: Scene) => scene.nodes.filter((n): n is TextNode => n.kind === "text" && READ_NAME.test(n.name));

/**
 * Gives each picked player the stamp. Players with nothing to stamp (no route
 * to number, the wrong side of the ball) are named and skipped; when nobody
 * could take it the coach is told why.
 */
export function applyMark(scene: Scene, id: MarkId, playerIds: string[], ink: string, width: number, z: number, flip: boolean): Done {
  const mark = markOf(id);
  if (!mark) return { error: "That stamp isn't available." };
  const picked = live(scene).filter((p) => playerIds.includes(p.id));
  if (!picked.length) return { error: `Pick a player first, or drag ${mark.label} onto one.` };
  if (STEPS[id] || id === "rollR" || id === "rollL") return quarterbackMove(scene, id, picked, ink, width, z, flip);

  let nodes = scene.nodes;
  const added: SceneNode[] = [];
  const under: string[] = [];
  const skipped: string[] = [];
  let zi = z;
  const qb = live(scene).find(isQ) ?? null;
  const done: PlayerNode[] = [];
  let toward = "";
  let removed = false;

  for (const p of picked) {
    switch (id) {
      case "spotlight": {
        nodes = without({ ...scene, nodes }, /^Spotlight/, p, 6);
        const n = spotlight(p, p.size, `Spotlight on ${who(p)}`, zi++);
        added.push(n);
        under.push(n.id);
        done.push(p);
        break;
      }
      case "cone": {
        nodes = nodes.filter((n) => !(n.kind === "path" && n.name === `Vision cone from ${who(p)}`));
        const c = cone(scene, p, qb, zi++);
        added.push(c.node);
        under.push(c.node.id);
        toward = c.toward;
        done.push(p);
        break;
      }
      case "callout": {
        const above = inside({ x: p.x, y: p.y - (p.size / 2 + 34) });
        nodes = without({ ...scene, nodes }, /^Callout$/, above, 6);
        added.push(label(above, "LOOK HERE", { name: "Callout", z: zi++, color: MARK_COLOR.navy, size: 17, boxed: true }));
        done.push(p);
        break;
      }
      case "read": {
        if (p.side !== "offense" || isQ(p)) {
          skipped.push(who(p));
          break;
        }
        const end = routeEnd(scene, p);
        if (!end) {
          skipped.push(who(p));
          break;
        }
        const at = inside({ x: end.x, y: end.y - 30 });
        const here = numbered({ ...scene, nodes }).find((n) => Math.hypot(n.x - at.x, n.y - at.y) <= 44);
        if (here) {
          nodes = nodes.filter((n) => n.id !== here.id);
          removed = true;
          done.push(p);
          break;
        }
        const used = new Set(numbered({ ...scene, nodes }).map((n) => Number(READ_NAME.exec(n.name)![1])));
        let next = 1;
        while (used.has(next) && next < 9) next++;
        added.push(label(at, String(next), { name: `Read ${next}`, z: zi++, color: MARK_COLOR.navy, size: 18, boxed: true }));
        toward = String(next);
        done.push(p);
        break;
      }
      case "target": {
        const end = routeEnd(scene, p) ?? { x: p.x, y: p.y };
        nodes = without({ ...scene, nodes }, /^Target/, end, 8);
        const g = uid("grp");
        added.push(ellipse(end, 56, 56, { name: "Target", z: zi++, color: MARK_COLOR.gold, fill: 0.2, width: 3.4, groupId: g }));
        added.push(ellipse(end, 12, 12, { name: "Target dot", z: zi++, color: MARK_COLOR.gold, fill: 1, width: 1, groupId: g }));
        done.push(p);
        break;
      }
      case "nogo": {
        nodes = without({ ...scene, nodes }, /^No-go/, p, 8);
        const g = uid("grp");
        const area = ellipse(p, 130, 70, { name: "No-go", z: zi++, color: MARK_COLOR.red, fill: 0.2, width: 2.6, dash: "dashed", groupId: g });
        added.push(area);
        under.push(area.id);
        added.push(label(p, "NO-GO", { name: "No-go label", z: zi++, color: MARK_COLOR.red, size: 16, groupId: g }));
        done.push(p);
        break;
      }
    }
  }

  if (!done.length) {
    return { error: id === "read" ? `${list(picked)} ${picked.length === 1 ? "has" : "have"} no route to number. Give ${picked.length === 1 ? "him" : "them"} one first, then number it.` : `${mark.label} didn't land on ${list(picked)}.` };
  }
  const base = { ...scene, nodes: [...nodes, ...added] };
  const out = under.length ? { ...base, nodes: behind(base.nodes, under) } : base;
  const left = skipped.length ? ` Skipped ${skipped.join(", ")}: no route to number.` : "";
  const message =
    id === "spotlight" ? `Spotlight on ${list(done)}. It stays where you put it, so drag it if he moves.`
    : id === "cone" ? `Vision cone from ${list(done)} toward ${toward}.`
    : id === "callout" ? "Callout added. Double-click it to change the words."
    : id === "read" ? (removed && !added.length ? `Read number taken off ${list(done)}'s route.` : `Read ${toward} on ${list(done)}'s route.${left}`)
    : id === "target" ? `Target on ${list(done)}'s route end.`
    : `No-go area on ${list(done)}.`;
  return { scene: out, ids: added.map((n) => n.id), message };
}

/**
 * The same stamp dropped on the empty field at `at`. The quarterback's moves
 * and his cone belong to him, so those go to the quarterback wherever the coach
 * clicked.
 */
export function placeMark(scene: Scene, id: MarkId, at: Point, ink: string, width: number, z: number, flip: boolean): Done {
  const mark = markOf(id);
  if (!mark) return { error: "That stamp isn't available." };
  if (STEPS[id] || id === "rollR" || id === "rollL") return quarterbackMove(scene, id, [], ink, width, z, flip);
  const spot = inside(at);
  let nodes = scene.nodes;
  const added: SceneNode[] = [];
  const under: string[] = [];
  let message = "";
  switch (id) {
    case "spotlight": {
      nodes = without(scene, /^Spotlight/, spot, 6);
      const n = spotlight(spot, 36, "Spotlight", z);
      added.push(n);
      under.push(n.id);
      message = "Spotlight placed. Drag it onto a player.";
      break;
    }
    case "cone": {
      const qb = live(scene).find(isQ);
      if (!qb) return { error: "There's no quarterback (Q) on the field. Add one first, then click him for his vision cone." };
      nodes = scene.nodes.filter((n) => !(n.kind === "path" && n.name === `Vision cone from ${who(qb)}`));
      const c = cone(scene, qb, qb, z);
      added.push(c.node);
      under.push(c.node.id);
      message = `Vision cone from ${who(qb)} toward ${c.toward}.`;
      break;
    }
    case "callout":
      nodes = without(scene, /^Callout$/, spot, 6);
      added.push(label(spot, "LOOK HERE", { name: "Callout", z, color: MARK_COLOR.navy, size: 17, boxed: true }));
      message = "Callout added. Double-click it to change the words.";
      break;
    case "read": {
      const used = new Set(numbered(scene).map((n) => Number(READ_NAME.exec(n.name)![1])));
      let next = 1;
      while (used.has(next) && next < 9) next++;
      added.push(label(spot, String(next), { name: `Read ${next}`, z, color: MARK_COLOR.navy, size: 18, boxed: true }));
      message = `Read ${next} placed. Drag it to the end of the route.`;
      break;
    }
    case "target": {
      nodes = without(scene, /^Target/, spot, 8);
      const g = uid("grp");
      added.push(ellipse(spot, 56, 56, { name: "Target", z, color: MARK_COLOR.gold, fill: 0.2, width: 3.4, groupId: g }));
      added.push(ellipse(spot, 12, 12, { name: "Target dot", z: z + 1, color: MARK_COLOR.gold, fill: 1, width: 1, groupId: g }));
      message = "Target placed. Drag it to where the ball goes.";
      break;
    }
    case "nogo": {
      nodes = without(scene, /^No-go/, spot, 8);
      const g = uid("grp");
      const area = ellipse(spot, 130, 70, { name: "No-go", z, color: MARK_COLOR.red, fill: 0.2, width: 2.6, dash: "dashed", groupId: g });
      added.push(area);
      under.push(area.id);
      added.push(label(spot, "NO-GO", { name: "No-go label", z: z + 1, color: MARK_COLOR.red, size: 16, groupId: g }));
      message = "No-go area placed. Drag its handles to fit.";
      break;
    }
  }
  const base = { ...scene, nodes: [...nodes, ...added] };
  return { scene: under.length ? { ...base, nodes: behind(base.nodes, under) } : base, ids: added.map((n) => n.id), message };
}
