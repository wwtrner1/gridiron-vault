import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanBrand } from "../../src/lib/brandData";
import { unitsPerYard, yardScale } from "../../src/lib/fieldUnits";
import { PACES, paceYards } from "../../src/lib/pace";
import { makePath } from "../../src/lib/scene";
import { emptyScene, makePlayer, OFFENSE_TOKENS } from "../../src/lib/presets";
import { ballAt, buildTimeline, positionsAt, trackAt } from "../../src/lib/runPlay";
import type { FieldView, Scene } from "../../src/lib/types";

/**
 * Run play's pace is in yards a second, so the same route takes the same time
 * on every field (the old speed was a fixed number of pixels, which ran the
 * red zone about twice as slow as the full field) and a faster pace shortens it.
 */
const VIEWS: FieldView[] = ["half", "full", "redzone", "flag", "blank"];

/** One receiver running `yards` straight upfield from the line of scrimmage on a view. */
function sceneWith(view: FieldView, yards: number): Scene {
  const scene = { ...emptyScene(420), view };
  const preset = OFFENSE_TOKENS.find((p) => p.code === "X") ?? OFFENSE_TOKENS[0];
  const x = makePlayer(preset, 520, 430);
  const up = yards * unitsPerYard(view === "blank" ? "half" : view);
  const route = makePath("line", { x: 520, y: 430 }, [{ x: 0, y: 0 }, { x: 0, y: -up }], "#0B1524", 3, 2);
  return { ...scene, nodes: [x, { ...route, fromId: x.id }] };
}

test("a 10-yard route takes the same time on every field", () => {
  const secs = VIEWS.map((v) => buildTimeline(sceneWith(v, 10)).tracks[0].secs);
  for (const s of secs) assert.ok(Math.abs(s - secs[0]) < 0.01, `${secs.join(", ")}`);
  // At 6 yards a second, ten yards is a little under two seconds.
  assert.ok(Math.abs(secs[0] - 10 / 6) < 0.02, `${secs[0]}`);
});

test("a faster pace shortens the run in proportion, and a longer route takes longer", () => {
  const scene = sceneWith("half", 12);
  const youth = buildTimeline(scene, "youth").tracks[0].secs;
  for (const p of PACES) {
    const s = buildTimeline(scene, p.id).tracks[0].secs;
    assert.ok(Math.abs(s - (12 / p.yps)) < 0.02, `${p.id}: ${s}`);
    assert.ok(s <= youth + 1e-9);
  }
  assert.ok(buildTimeline(sceneWith("half", 20)).tracks[0].secs > buildTimeline(sceneWith("half", 6)).tracks[0].secs * 3);
  // An unknown pace reads as the default rather than breaking the clock.
  assert.equal(paceYards("warp"), paceYards("youth"));
});

test("the player is on his spot at the snap, halfway at half the time and at the end after it", () => {
  for (const view of VIEWS) {
    const scene = sceneWith(view, 10);
    const tl = buildTimeline(scene);
    const t = tl.tracks[0];
    const y = yardScale(view).y;
    assert.deepEqual(trackAt(t, 0), { x: 520, y: 430 });
    const mid = trackAt(t, t.secs / 2);
    assert.ok(Math.abs(430 - mid.y - 5 * y) < 0.5, `${view}: ${430 - mid.y} vs ${5 * y}`);
    const end = trackAt(t, t.secs + 5);
    assert.ok(Math.abs(430 - end.y - 10 * y) < 0.5);
    assert.ok(tl.duration >= t.secs);
  }
});

test("a bent route is timed leg by leg with the field's own across and up scales", () => {
  const view: FieldView = "full";
  const s = yardScale(view);
  const base = sceneWith(view, 0);
  const x = base.nodes[0];
  const route = makePath("line", { x: 520, y: 430 }, [{ x: 0, y: 0 }, { x: 0, y: -5 * s.y }, { x: 5 * s.x, y: -5 * s.y }], "#0B1524", 3, 2);
  const tl = buildTimeline({ ...base, nodes: [x, { ...route, fromId: x.id }] });
  const t = tl.tracks[0];
  assert.ok(Math.abs(t.yards - 10) < 0.01, `${t.yards}`);
  assert.equal(t.segSecs.length, 2);
  assert.ok(Math.abs(t.segSecs[0] - 5 / 6) < 0.01 && Math.abs(t.segSecs[1] - 5 / 6) < 0.01);
});

test("the ball still goes out on a first read at the new pace", () => {
  const scene = sceneWith("half", 12);
  const q = makePlayer(OFFENSE_TOKENS.find((p) => p.code === "QB") ?? OFFENSE_TOKENS[0], 520, 470);
  const nodes = scene.nodes.map((n) => (n.kind === "path" ? { ...n, firstRead: true } : n));
  const withQ = { ...scene, nodes: [...nodes, q] };
  const tl = buildTimeline(withQ);
  assert.ok(tl.throwAt !== null && tl.throwAt >= 1.2 && tl.throwAt < tl.duration);
  const at = positionsAt(withQ, tl, tl.throwAt! + 0.2);
  assert.ok(ballAt(tl, at, tl.throwAt! + 0.2));
  assert.equal(ballAt(tl, at, 0.1), null);
});

test("the pace is kept with the brand only when it isn't the default", () => {
  assert.equal(cleanBrand({ runPace: "pro" }).runPace, "pro");
  assert.equal(cleanBrand({ runPace: "youth" }).runPace, undefined);
  assert.equal(cleanBrand({ runPace: "warp" }).runPace, undefined);
  assert.equal(cleanBrand({}).runPace, undefined);
});
