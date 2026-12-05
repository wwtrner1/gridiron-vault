import assert from "node:assert/strict";
import { test } from "node:test";
import { linesOf } from "../../src/lib/assignments";
import { CONCEPTS, CONCEPT_SETS, conceptScene } from "../../src/lib/concepts";
import { routeSummary } from "../../src/lib/explain";
import { toWorld } from "../../src/lib/geometry";
import { applyMark, isQbMove, MARK_COLOR, MARKS, markOf, placeMark } from "../../src/lib/markStamps";
import type { MarkId } from "../../src/lib/markStamps";
import { TONE_COLOR } from "../../src/lib/lessonMarks";
import { unitsFor } from "../../src/lib/quickRoutes";
import { MARK_TILES, applyTile, placeTile } from "../../src/lib/routeLibrary";
import { buildTimeline } from "../../src/lib/runPlay";
import { buildLesson, defaultLook } from "../../src/lib/teach";
import { turnAround } from "../../src/lib/scene";
import type { PathNode, PlayerNode, Scene, ShapeNode, TextNode } from "../../src/lib/types";

/**
 * The Designer's stamps (`lib/markStamps.ts`): the Film Room's marks and the
 * quarterback's drops and rollouts as one-click tiles. They are drawn from
 * ordinary nodes, so what matters here is that each lands where it should,
 * stamping twice replaces instead of piling up, no reader mistakes a stamp for a
 * route (the timeline, the route summary and the lesson stay as they were), and a
 * play drawn from the defense's end gets the same stamp on the coach's screen.
 */
const set = CONCEPT_SETS.find((s) => s.id === "11")!;
const smash = () => conceptScene(set, CONCEPTS[0]);
const ink = "#111111";
const player = (scene: Scene, label: string) => scene.nodes.find((n): n is PlayerNode => n.kind === "player" && n.label === label)!;
const tile = (id: MarkId) => MARK_TILES.find((t) => t.action === id)!;
const give = (scene: Scene, id: MarkId, who: string[]) => {
  const out = applyTile(scene, tile(id), who.map((l) => player(scene, l).id), ink, 3, 100);
  assert.ok(!("error" in out), "error" in out ? out.error : "");
  return out as Exclude<typeof out, { error: string }>;
};
const shapes = (scene: Scene, name: RegExp) => scene.nodes.filter((n): n is ShapeNode => n.kind === "shape" && name.test(n.name));
const texts = (scene: Scene, name: RegExp) => scene.nodes.filter((n): n is TextNode => n.kind === "text" && name.test(n.name));
const paths = (scene: Scene, name: RegExp) => scene.nodes.filter((n): n is PathNode => n.kind === "path" && name.test(n.name));
const near = (a: number, b: number, tol = 0.001) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test("there are eleven stamp tiles, each with its own name, drawing and hint, in the Film Room's colors", () => {
  assert.equal(MARKS.length, 11);
  assert.equal(MARK_TILES.length, 11);
  assert.equal(new Set(MARK_TILES.map((t) => t.id)).size, 11);
  assert.equal(new Set(MARKS.map((m) => m.label)).size, 11);
  for (const t of MARK_TILES) {
    assert.equal(t.kind, "mark");
    assert.ok(t.icon.startsWith("M"), t.label);
    assert.ok(t.hint && t.hint.length > 20, t.label);
  }
  assert.deepEqual(
    MARKS.filter((m) => m.depth).map((m) => `${m.label}: ${m.depth}`),
    ["3-step drop: 3 yds", "5-step drop: 5 yds", "7-step drop: 7 yds"],
  );
  assert.equal(MARK_COLOR.gold, TONE_COLOR.gold);
  assert.equal(MARK_COLOR.cyan, TONE_COLOR.cyan);
  assert.equal(MARK_COLOR.red, TONE_COLOR.red);
  assert.equal(markOf("nope"), undefined);
});

test("the spotlight is a gold ring under the player, under every line, and stamping him again replaces it", () => {
  const scene = smash();
  const x = player(scene, "X");
  const out = give(scene, "spotlight", ["X"]);
  const ring = shapes(out.scene, /^Spotlight on X$/);
  assert.equal(ring.length, 1);
  assert.deepEqual([ring[0].x, ring[0].y], [x.x, x.y]);
  assert.equal(ring[0].stroke, MARK_COLOR.gold);
  assert.equal(ring[0].shapeType, "ellipse");
  assert.equal(out.scene.nodes.length, scene.nodes.length + 1);
  assert.ok(ring[0].z < Math.min(...scene.nodes.map((n) => n.z)), "it sits under everything that was already there");
  assert.deepEqual(out.ids, [ring[0].id]);
  assert.match(out.message, /^Spotlight on X\./);
  const again = give(out.scene, "spotlight", ["X"]);
  assert.equal(shapes(again.scene, /^Spotlight/).length, 1, "replaced, not doubled");
  const two = give(out.scene, "spotlight", ["Z", "Y"]);
  assert.equal(shapes(two.scene, /^Spotlight/).length, 3);
  assert.match(two.message, /^Spotlight on Z, Y\./);
});

test("the vision cone is a closed cyan line from the quarterback to the first read, which no reader counts as a route", () => {
  const scene = smash();
  // Make the Z route the first read, so there is something to aim at.
  const z = player(scene, "Z");
  const zRoute = linesOf(scene, z)[0];
  const first: Scene = { ...scene, nodes: scene.nodes.map((n) => (n.id === zRoute.id ? { ...n, firstRead: true } : n)) };
  const q = player(first, "Q");
  const out = give(first, "cone", ["Q"]);
  const cone = paths(out.scene, /^Vision cone from Q$/);
  assert.equal(cone.length, 1);
  const c = cone[0];
  assert.equal(c.closed, true);
  assert.equal(c.stroke, MARK_COLOR.cyan);
  assert.equal(c.points.length, 3);
  assert.deepEqual([c.x, c.y], [q.x, q.y]);
  // Its middle points at the end of the first read.
  const last = zRoute.points[zRoute.points.length - 1];
  const end = { x: zRoute.x + last.x, y: zRoute.y + last.y };
  const mid = { x: (c.points[1].x + c.points[2].x) / 2, y: (c.points[1].y + c.points[2].y) / 2 };
  near(Math.atan2(mid.y, mid.x), Math.atan2(end.y - q.y, end.x - q.x), 0.01);
  assert.ok(Math.hypot(mid.x, mid.y) > Math.hypot(end.x - q.x, end.y - q.y), "it runs a little past the receiver");
  assert.ok(c.z < Math.min(...first.nodes.map((n) => n.z)), "under everything else");
  assert.match(out.message, /toward the first read/);
  // Not a route to anybody: the quarterback's lines, the timeline and the route summary are untouched.
  assert.deepEqual(linesOf(out.scene, player(out.scene, "Q")), linesOf(first, q));
  assert.equal(buildTimeline(out.scene).tracks.length, buildTimeline(first).tracks.length);
  assert.equal(routeSummary(out.scene), routeSummary(first));
  // Without a first read it points downfield.
  const plain = give(smash(), "cone", ["Q"]);
  const p = paths(plain.scene, /^Vision cone/)[0];
  const m = { x: (p.points[1].x + p.points[2].x) / 2, y: (p.points[1].y + p.points[2].y) / 2 };
  near(m.x, 0, 0.001);
  assert.ok(m.y < 0, "up the card is downfield");
  assert.match(plain.message, /downfield/);
  // Stamping again replaces.
  assert.equal(paths(give(out.scene, "cone", ["Q"]).scene, /^Vision cone/).length, 1);
});

test("a defender's cone looks at the quarterback", () => {
  const base = smash();
  const q = player(base, "Q");
  const defender: PlayerNode = { ...(player(base, "X") as PlayerNode), id: "d1", label: "F", name: "Free safety", side: "defense", x: q.x + 120, y: q.y - 260 };
  const scene: Scene = { ...base, nodes: [...base.nodes, defender] };
  const out = applyTile(scene, tile("cone"), ["d1"], ink, 3, 100);
  assert.ok(!("error" in out));
  const c = paths((out as { scene: Scene }).scene, /^Vision cone from F$/)[0];
  const mid = { x: (c.points[1].x + c.points[2].x) / 2, y: (c.points[1].y + c.points[2].y) / 2 };
  near(Math.atan2(mid.y, mid.x), Math.atan2(q.y - defender.y, q.x - defender.x), 0.01);
  assert.match((out as { message: string }).message, /toward the quarterback/);
});

test("a callout is a boxed tag above the player that the coach can reword, one per spot", () => {
  const scene = smash();
  const y = player(scene, "Y");
  const out = give(scene, "callout", ["Y"]);
  const tag = texts(out.scene, /^Callout$/);
  assert.equal(tag.length, 1);
  assert.equal(tag[0].text, "LOOK HERE");
  assert.equal(tag[0].boxed, true);
  assert.equal(tag[0].x, y.x);
  assert.ok(tag[0].y < y.y - y.size / 2, "above him");
  assert.equal(texts(give(out.scene, "callout", ["Y"]).scene, /^Callout$/).length, 1);
  assert.equal(texts(give(out.scene, "callout", ["Y", "Z"]).scene, /^Callout$/).length, 2);
});

test("read numbers go at the end of a route in order, a second stamp takes one off, and a player with no route says so", () => {
  const scene = smash();
  const one = give(scene, "read", ["X"]);
  const n1 = texts(one.scene, /^Read 1$/);
  assert.equal(n1.length, 1);
  assert.equal(n1[0].text, "1");
  assert.equal(n1[0].boxed, true);
  const xr = linesOf(scene, player(scene, "X"))[0];
  const last = xr.points[xr.points.length - 1];
  near(n1[0].x, xr.x + last.x);
  assert.ok(n1[0].y < xr.y + last.y, "beyond the end of the route");
  assert.match(one.message, /^Read 1 on X's route\./);
  const two = give(one.scene, "read", ["Y"]);
  assert.deepEqual(texts(two.scene, /^Read \d$/).map((t) => t.text).sort(), ["1", "2"]);
  const off = give(two.scene, "read", ["X"]);
  assert.deepEqual(texts(off.scene, /^Read \d$/).map((t) => t.text), ["2"]);
  assert.match(off.message, /taken off X's route/);
  assert.equal(off.ids.length, 0);
  // The numbers are labels: no reader takes them for routes.
  assert.equal(routeSummary(two.scene), routeSummary(scene));
  // Nobody to number: the center blocks, the quarterback never gets one.
  const none = applyTile(scene, tile("read"), [player(scene, "Q").id], ink, 3, 100);
  assert.ok("error" in none);
  const bare: Scene = { ...scene, nodes: scene.nodes.filter((n) => n.kind !== "path") };
  const missing = applyTile(bare, tile("read"), [player(bare, "X").id], ink, 3, 100);
  assert.ok("error" in missing && /no route to number/.test(missing.error));
  // A mixed pick numbers the receivers and names who was skipped.
  const mixed = give(scene, "read", ["X", "Q"]);
  assert.match(mixed.message, /Skipped Q/);
  assert.equal(texts(mixed.scene, /^Read \d$/).length, 1);
});

test("the target is a gold ring and dot, grouped, at the end of the receiver's route", () => {
  const scene = smash();
  const out = give(scene, "target", ["Z"]);
  const ring = shapes(out.scene, /^Target$/);
  const dot = shapes(out.scene, /^Target dot$/);
  assert.equal(ring.length, 1);
  assert.equal(dot.length, 1);
  assert.equal(ring[0].groupId, dot[0].groupId);
  assert.ok(ring[0].groupId);
  assert.equal(ring[0].stroke, MARK_COLOR.gold);
  const zr = linesOf(scene, player(scene, "Z"))[0];
  const last = zr.points[zr.points.length - 1];
  assert.deepEqual([ring[0].x, ring[0].y], [zr.x + last.x, zr.y + last.y]);
  assert.deepEqual(out.ids.length, 2);
  assert.equal(shapes(give(out.scene, "target", ["Z"]).scene, /^Target$/).length, 1, "replaced, with its dot");
  assert.equal(shapes(give(out.scene, "target", ["Z"]).scene, /^Target dot$/).length, 1);
});

test("the no-go area is a red dashed ring under everything with its label, and its name never says zone", () => {
  const scene = smash();
  const out = give(scene, "nogo", ["S"]);
  const area = shapes(out.scene, /^No-go$/)[0];
  const tag = texts(out.scene, /^No-go label$/)[0];
  assert.equal(area.stroke, MARK_COLOR.red);
  assert.equal(area.dash, "dashed");
  assert.equal(tag.text, "NO-GO");
  assert.equal(area.groupId, tag.groupId);
  assert.ok(area.z < Math.min(...scene.nodes.map((n) => n.z)));
  for (const n of out.scene.nodes) assert.ok(!/zone/i.test(n.name) || !out.ids.includes(n.id), "a defender-zone reader looks for 'zone' in a shape's name");
  assert.equal(shapes(give(out.scene, "nogo", ["S"]).scene, /^No-go$/).length, 1);
});

test("a drop is a dotted line from the quarterback, as long as its yards, and replaces his old route", () => {
  const scene = smash();
  const q = player(scene, "Q");
  const u = unitsFor(scene);
  for (const [id, yards] of [["drop3", 3], ["drop5", 5], ["drop7", 7]] as const) {
    const out = give(scene, id, ["Q"]);
    const drop = paths(out.scene, new RegExp(`^Q ${yards}-step drop$`));
    assert.equal(drop.length, 1, id);
    assert.equal(drop[0].style, "dotted");
    assert.equal(drop[0].endCap, "arrow");
    assert.equal(drop[0].assignOf, q.id);
    assert.deepEqual([drop[0].x, drop[0].y], [q.x, q.y]);
    near(drop[0].points[1].y, yards * u.y, 0.01);
    assert.equal(drop[0].points[1].x, 0);
    assert.ok(isQbMove(drop[0]));
    assert.match(out.message, new RegExp(`^${yards}-step drop for Q\\.`));
  }
  // Another drop replaces the first; a click anywhere on the empty field still gives it to the quarterback.
  const five = give(scene, "drop5", ["Q"]);
  assert.equal(linesOf(give(five.scene, "drop7", ["Q"]).scene, q).length, 1);
  const placed = placeTile(scene, tile("drop3"), { x: 40, y: 600 }, ink, 3, 100);
  assert.ok(!("error" in placed));
  assert.equal(paths((placed as { scene: Scene }).scene, /^Q 3-step drop$/).length, 1);
  // Clicking another player still draws the quarterback's drop.
  assert.equal(paths(give(scene, "drop5", ["X"]).scene, /^Q 5-step drop$/).length, 1);
});

test("a drop is the quarterback's own footwork: the timeline moves him, the lesson and the route summary don't change", () => {
  const scene = smash();
  const q = player(scene, "Q");
  const u = unitsFor(scene);
  const out = give(scene, "drop5", ["Q"]);
  const before = buildTimeline(scene);
  const after = buildTimeline(out.scene);
  assert.equal(before.tracks.some((t) => t.playerId === q.id), false);
  const track = after.tracks.find((t) => t.playerId === q.id)!;
  assert.ok(track, "he is a mover now");
  near(track.total, 5 * u.y, 0.01);
  assert.equal(after.tracks.length, before.tracks.length + 1);
  assert.equal(routeSummary(out.scene), routeSummary(scene), "no 'Q short' in the play's name");
  const a = buildLesson(scene, "Smash", defaultLook(scene), "X");
  const b = buildLesson(out.scene, "Smash", defaultLook(out.scene), "X");
  assert.deepEqual(b.result.rows.map((r) => [r.id, r.read, r.status]), a.result.rows.map((r) => [r.id, r.read, r.status]));
  // The quarterback drops back, so the lesson's QB is behind where he started at the end of the drop.
  const qEnd = b.motion.offense.get(q.id)!.at(-1)!;
  assert.ok(qEnd.y >= q.y + 3 * u.y, `he ends ${Math.round(qEnd.y - q.y)} units back`);
});

test("a rollout curves back and out toward the side the coach chose, kept on the field", () => {
  const scene = smash();
  const q = player(scene, "Q");
  const u = unitsFor(scene);
  for (const [id, sign] of [["rollR", 1], ["rollL", -1]] as const) {
    const out = give(scene, id, ["Q"]);
    const roll = paths(out.scene, /^Q rollout (right|left)$/)[0];
    assert.equal(roll.curve, "spline");
    assert.equal(roll.points.length, 3);
    const end = roll.points[2];
    assert.equal(Math.sign(end.x), sign);
    near(Math.abs(end.x), 9 * u.x, 0.01);
    assert.ok(end.y > 0 && end.y < 3 * u.y, "stays behind the line, a little deeper than he started");
    assert.ok(q.y + end.y < scene.losY + 12 * u.y);
    assert.match(out.message, new RegExp(`^Rollout ${sign > 0 ? "right" : "left"} for Q\\.`));
    assert.ok(isQbMove(roll));
  }
  // A quarterback near the sideline keeps the rollout on the card.
  const wide: Scene = { ...scene, nodes: scene.nodes.map((n) => (n.id === q.id ? { ...n, x: 980 } : n)) };
  const out = give(wide, "rollR", ["Q"]);
  const roll = paths(out.scene, /^Q rollout right$/)[0];
  assert.ok(roll.x + roll.points[2].x <= 1040 - 16);
});

test("a drop or a cone with no quarterback on the field says to add one", () => {
  const scene = smash();
  const none: Scene = { ...scene, nodes: scene.nodes.filter((n) => !(n.kind === "player" && n.label === "Q")) };
  for (const id of ["drop3", "rollR"] as const) {
    const out = applyTile(none, tile(id), [player(none, "X").id], ink, 3, 100);
    assert.ok("error" in out && /no quarterback/.test(out.error), id);
    const placed = placeTile(none, tile(id), { x: 300, y: 500 }, ink, 3, 100);
    assert.ok("error" in placed && /no quarterback/.test(placed.error), id);
  }
  const cone = placeTile(none, tile("cone"), { x: 300, y: 500 }, ink, 3, 100);
  assert.ok("error" in cone);
});

test("with nobody picked each stamp drops where the coach clicked", () => {
  const scene = smash();
  const at = { x: 330, y: 250 };
  const spot = placeTile(scene, tile("spotlight"), at, ink, 3, 100);
  assert.ok(!("error" in spot));
  const ring = shapes((spot as { scene: Scene }).scene, /^Spotlight$/)[0];
  assert.deepEqual([ring.x, ring.y], [at.x, at.y]);
  const call = placeTile(scene, tile("callout"), at, ink, 3, 100) as { scene: Scene };
  assert.deepEqual([texts(call.scene, /^Callout$/)[0].x, texts(call.scene, /^Callout$/)[0].y], [at.x, at.y]);
  const target = placeTile(scene, tile("target"), at, ink, 3, 100) as { scene: Scene };
  assert.equal(shapes(target.scene, /^Target/).length, 2);
  const nogo = placeTile(scene, tile("nogo"), at, ink, 3, 100) as { scene: Scene };
  assert.equal(shapes(nogo.scene, /^No-go$/).length, 1);
  const read = placeTile(scene, tile("read"), at, ink, 3, 100) as { scene: Scene };
  assert.equal(texts(read.scene, /^Read 1$/).length, 1);
  const read2 = placeTile(read.scene, tile("read"), { x: 500, y: 250 }, ink, 3, 100) as { scene: Scene };
  assert.deepEqual(texts(read2.scene, /^Read \d$/).map((t) => t.text).sort(), ["1", "2"]);
  const cone = placeTile(scene, tile("cone"), at, ink, 3, 100) as { scene: Scene; message: string };
  assert.equal(paths(cone.scene, /^Vision cone from Q$/).length, 1);
  // Right at the card's edge a tag still sits inside it.
  const edge = placeTile(scene, tile("callout"), { x: 4, y: 4 }, ink, 3, 100) as { scene: Scene };
  assert.ok(texts(edge.scene, /^Callout$/)[0].x >= 26 && texts(edge.scene, /^Callout$/)[0].y >= 26);
  const direct = placeMark(scene, "spotlight", at, ink, 3, 100, false);
  assert.ok(!("error" in direct));
});

test("from the defense's end the same stamp lands on the same player and a rollout still goes right on the coach's screen", () => {
  const upright = smash();
  const turned = turnAround(upright);
  assert.equal(turned.pov, "defense");
  const sig = (s: Scene) =>
    s.nodes
      .filter((n) => n.kind !== "player")
      .map((n) => `${n.kind}:${n.name}:${Math.round(n.x)},${Math.round(n.y)}`)
      .sort();
  for (const [id, who] of [["spotlight", ["X"]], ["callout", ["Y"]], ["read", ["Z"]], ["target", ["Z"]], ["nogo", ["S"]], ["cone", ["Q"]], ["drop5", ["Q"]]] as const) {
    const a = give(upright, id, [...who]);
    const b = give(turned, id, [...who]);
    assert.equal(b.scene.pov, "defense", id);
    // The turned play's stamp is the upright stamp turned round with the card.
    assert.deepEqual(sig(b.scene), sig(turnAround(a.scene)), id);
  }
  // Right on the coach's screen: the turned card's own x grows to the right (the turned line carries negative scales, so read it in world points).
  const q = player(turned, "Q");
  const roll = paths(give(turned, "rollR", ["Q"]).scene, /^Q rollout right$/)[0];
  assert.equal(roll.assignOf, q.id);
  const dx = toWorld(roll, roll.points[2]).x - q.x;
  assert.ok(dx > 0, `rollout right moved ${Math.round(dx)} on the turned card`);
  const left = paths(give(turned, "rollL", ["Q"]).scene, /^Q rollout left$/)[0];
  assert.ok(toWorld(left, left.points[2]).x < q.x);
  // And the drop still goes back from the line, which on the turned card is up the screen.
  const drop = paths(give(turned, "drop5", ["Q"]).scene, /^Q 5-step drop$/)[0];
  assert.ok(toWorld(drop, drop.points[1]).y < q.y, "back from the line is up the turned card");
});

test("stamps that no reader should mistake for a route are not routes: lines and zones read the same with all of them on", () => {
  const scene = smash();
  const z = player(scene, "Z");
  const zr = linesOf(scene, z)[0];
  const marked: Scene = { ...scene, nodes: scene.nodes.map((n) => (n.id === zr.id ? { ...n, firstRead: true } : n)) };
  let s = marked;
  for (const [id, who] of [["spotlight", ["Z"]], ["cone", ["Q"]], ["callout", ["Y"]], ["read", ["Z"]], ["target", ["Z"]], ["nogo", ["S"]]] as const) s = give(s, id, [...who]).scene;
  for (const p of ["X", "Y", "Z", "S", "H", "C"]) assert.equal(linesOf(s, player(s, p)).length, linesOf(marked, player(marked, p)).length, p);
  assert.equal(buildTimeline(s).tracks.length, buildTimeline(marked).tracks.length);
  assert.equal(routeSummary(s), routeSummary(marked));
});

test("a stamp with the wrong pick says so in coach words", () => {
  const scene = smash();
  const none = applyMark(scene, "spotlight", [], ink, 3, 100, false);
  assert.ok("error" in none && /Pick a player first/.test(none.error));
  const gone = applyMark(scene, "target", ["nobody"], ink, 3, 100, false);
  assert.ok("error" in gone);
  assert.ok("error" in applyMark(scene, "bogus" as MarkId, [player(scene, "X").id], ink, 3, 100, false));
  assert.ok("error" in placeMark(scene, "bogus" as MarkId, { x: 10, y: 10 }, ink, 3, 100, false));
});
