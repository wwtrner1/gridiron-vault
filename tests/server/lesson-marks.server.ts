import assert from "node:assert/strict";
import { test } from "node:test";
import { CONCEPTS, CONCEPT_SETS, conceptScene } from "../../src/lib/concepts";
import { CONE, coneFrom, eyesAt, marksFor, pillWidth, progression, quarterbackId, toneOf } from "../../src/lib/lessonMarks";
import { buildLesson, defaultLook } from "../../src/lib/teach";
import type { StepId } from "../../src/lib/teach";

/**
 * The marks a lesson lays over the field (`lib/lessonMarks.ts`): which player a
 * step lights, where the quarterback's eyes are along the read order, the
 * badges, and the callout that waits for the ball. The flat field, the 3D field
 * and the video all draw these, so a wrong answer here is wrong in all three.
 */
const lessons = CONCEPT_SETS.flatMap((set) =>
  CONCEPTS.map((c) => {
    const scene = conceptScene(set, c);
    const lesson = buildLesson(scene, c.name, defaultLook(scene), "X");
    return { name: `${set.id} ${c.id}`, scene, lesson };
  }),
);
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

test("the look and zones steps are left clean: nothing is lit, no cone, no badges, no callout", () => {
  for (const { name, scene, lesson } of lessons)
    for (const step of ["look", "zones"] as StepId[]) {
      const m = marksFor(lesson, scene, step, "X", 0);
      assert.deepEqual({ ...m, reads: m.reads.length }, { spots: [], isolate: null, cone: false, reads: 0, callouts: [] }, `${name} ${step}`);
    }
});

test("the call lights the quarterback and the first read, numbers every read in order and calls out the first", () => {
  for (const { name, scene, lesson } of lessons) {
    const qb = quarterbackId(scene);
    assert.ok(qb, `${name} has a quarterback`);
    const rows = [...lesson.result.rows].sort((a, b) => a.read - b.read);
    const m = marksFor(lesson, scene, "call", "X", 0);
    assert.deepEqual(m.spots, [{ id: qb, tone: "cyan" }, { id: rows[0].id, tone: "gold" }], name);
    assert.deepEqual(m.callouts, [{ id: rows[0].id, text: "FIRST READ", tone: "gold" }], name);
    assert.deepEqual(m.reads.map((r) => r.n), rows.map((r) => r.read), name);
    assert.deepEqual(ids(m.reads), ids(rows), name);
    assert.equal(m.cone, false, name);
  }
});

test("the snap shows the quarterback's cone and badges; the read adds the status of the throw only once the ball is out", () => {
  for (const { name, scene, lesson } of lessons) {
    const qb = quarterbackId(scene)!;
    const snap = marksFor(lesson, scene, "snap", "X", 0.5);
    assert.deepEqual(snap.spots, [{ id: qb, tone: "cyan" }], name);
    assert.equal(snap.cone, true, name);
    assert.deepEqual(snap.callouts, [], name);

    const { target, throwAt } = lesson.result;
    const early = marksFor(lesson, scene, "read", "X", Math.max(0, throwAt - 0.05));
    assert.deepEqual(early.spots, [{ id: qb, tone: "cyan" }], `${name} before the throw`);
    assert.deepEqual(early.callouts, [], `${name} before the throw`);
    const late = marksFor(lesson, scene, "read", "X", throwAt + 0.05);
    if (!target) {
      assert.deepEqual(late.callouts, [], `${name}: nobody to throw to`);
      continue;
    }
    const tone = toneOf(target.status);
    assert.deepEqual(late.spots, [{ id: qb, tone: "cyan" }, { id: target.id, tone }], name);
    assert.equal(late.callouts.length, 1, name);
    assert.equal(late.callouts[0].id, target.id, name);
    assert.equal(late.callouts[0].tone, tone, name);
    assert.ok(target.status === "covered" ? late.callouts[0].text === "COVERED" : /^(OPEN|TIGHT) · /.test(late.callouts[0].text), `${name}: "${late.callouts[0].text}"`);
  }
});

test("your job isolates the one player and says so; a letter the play lacks marks nothing", () => {
  for (const { name, scene, lesson } of lessons) {
    const row = lesson.result.rows[0];
    const m = marksFor(lesson, scene, "job", row.label, 0);
    assert.equal(m.isolate, row.id, name);
    assert.deepEqual(m.spots, [{ id: row.id, tone: "gold" }], name);
    assert.deepEqual(m.callouts, [{ id: row.id, text: "YOUR JOB", tone: "gold" }], name);
    assert.equal(m.cone, false, name);
    assert.equal(m.reads.length, 0, name);
    const none = marksFor(lesson, scene, "job", "ZZ", 0);
    assert.equal(none.isolate, null, name);
    assert.deepEqual(none.spots, [], name);
  }
});

test("the quarterback's eyes start on read 1, work down the order, never go back, and end on the receiver he throws to", () => {
  for (const { name, lesson } of lessons) {
    const { throwAt, target } = lesson.result;
    const order = progression(lesson);
    assert.ok(order.length >= 1, name);
    const first = eyesAt(lesson, 0);
    assert.ok(first, name);
    assert.equal(first.read, order[0].read, `${name} opens on the first read`);
    let last = -1;
    for (let t = 0; t < throwAt; t += 0.05) {
      const e = eyesAt(lesson, t);
      assert.ok(e && Number.isFinite(e.at.x) && Number.isFinite(e.at.y), `${name} at ${t.toFixed(2)}`);
      assert.ok(e.read >= last, `${name}: read ${e.read} after ${last} at ${t.toFixed(2)}`);
      last = e.read;
    }
    const thrown = eyesAt(lesson, throwAt + 0.2);
    if (target) {
      assert.equal(thrown?.id, target.id, name);
      assert.equal(thrown?.read, target.read, name);
    }
    // Every read he works through is one the throw's target comes at or after.
    if (target) assert.ok(order.every((r) => r.read <= target.read), name);
  }
});

test("a cone points from one player at another and runs a little past him", () => {
  const c = coneFrom({ x: 0, y: 0 }, { x: 30, y: 40 });
  assert.equal(Math.round(c.dist), 50);
  assert.ok(Math.abs(c.angle - Math.atan2(40, 30)) < 1e-9);
  assert.ok(c.length > c.dist);
  assert.ok(CONE.half > 0.05 && CONE.half < 0.5, "a cone, not a line and not a half-circle");
  assert.equal(Math.round(coneFrom({ x: 5, y: 5 }, { x: 5, y: 5 }).dist), 0);
});

test("a callout's pill is wide enough for its words and grows with them", () => {
  assert.ok(pillWidth("YOUR JOB", 15) > pillWidth("COVERED", 15));
  assert.ok(pillWidth("OPEN · 10+ YD", 15) > pillWidth("OPEN", 15));
  assert.ok(pillWidth("FIRST READ", 30) > pillWidth("FIRST READ", 15));
});
