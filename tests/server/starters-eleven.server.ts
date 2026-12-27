import assert from "node:assert/strict";
import { test } from "node:test";
import { FORMATION_NAMES, formationsFor, isElevenOnly, layoutFormation, naturalPersonnel } from "../../src/lib/formations";
import { SAMPLE_STARTERS, TIERS, heldBack, starterOpen } from "../../src/lib/plan";
import { ELEVEN_PLAYS, elevenPlay } from "../../src/lib/readyEleven";
import { ELEVEN_BOOK_NAME, ELEVEN_BOOK_SIZE, READY_BOOK_NAME, READY_BOOK_NAMES } from "../../src/lib/readyPlaybook";
import { WHY_IT_WORKS, bestAgainst } from "../../src/lib/starterIntel";
import { FLAG_STARTER_COUNT, STARTERS, STARTERS_IN_ORDER, STARTER_GAMES, starterFormationOnly, starterGame, starterPlay, starterScene } from "../../src/lib/starters";
import { STARTERS_11 } from "../../src/lib/starters11";
import { CANVAS_H, CANVAS_W, ELEVEN_FORMATIONS, FORMATIONS, STOCK_FORMATIONS } from "../../src/lib/types";
import type { PathNode, PlayerNode, Scene } from "../../src/lib/types";

/**
 * The 11-man offense (Wes, 2026-12-18): his 23 formations in the Formation
 * library and the 50 starter plays drawn from them (`lib/starters11.ts`), shown
 * before the flag plays and filed as the Ready-to-Go 11-Man Playbook. What is
 * held here: every play is a full eleven with a job for everyone, nothing is
 * drawn off the card, the counts the site states are the counts in the code,
 * and the free plan still opens only its five sample plays.
 */
const players = (scene: Scene) => scene.nodes.filter((n): n is PlayerNode => n.kind === "player");
const lines = (scene: Scene) => scene.nodes.filter((n): n is PathNode => n.kind === "path");

test("the 11-man starters are numbered after the flag plays and shown before them", () => {
  assert.equal(STARTERS_11.length, 50);
  assert.equal(FLAG_STARTER_COUNT, 56);
  assert.equal(STARTERS.length, 106);
  assert.deepEqual(
    STARTERS_11.map((s) => s.n),
    Array.from({ length: 50 }, (_, i) => 57 + i),
  );
  assert.equal(new Set(STARTERS.map((s) => s.n)).size, STARTERS.length, "a starter number is used twice");
  assert.equal(new Set(STARTERS.map((s) => s.name)).size, STARTERS.length, "two starters share a name");

  // 11-man first wherever the library is listed.
  assert.deepEqual(STARTERS_IN_ORDER.slice(0, 50), STARTERS_11);
  assert.equal(STARTERS_IN_ORDER.length, STARTERS.length);
  assert.deepEqual(
    STARTER_GAMES.map((g) => g.id),
    ["11", "5v5"],
  );
  assert.deepEqual(STARTERS_IN_ORDER.slice(0, 4).map((s) => s.name), ["Dallas Pro Iso", "Dallas Pro Power O", "Dallas Pro Toss Sweep", "Dallas Pro Play-Action Post"]);
  for (const spec of STARTERS) assert.equal(starterGame(spec), spec.n > FLAG_STARTER_COUNT ? "11" : "5v5", spec.name);

  // Offense only, as asked: runs and passes, each tagged for the Vault's filter.
  assert.equal(STARTERS_11.filter((s) => s.playType === "run").length, 22);
  assert.equal(STARTERS_11.filter((s) => s.playType === "pass").length, 28);
  for (const spec of STARTERS_11) assert.ok(spec.tags.includes("11-man"), `${spec.name} has no 11-man tag`);
});

test("every 11-man starter is a full eleven in one of the 11-man sets, with a job for everyone", () => {
  for (const spec of STARTERS_11) {
    const scene = starterScene(spec);
    const who = players(scene);
    assert.equal(who.length, 11, `${spec.name} has ${who.length} players`);
    assert.ok(who.every((p) => p.side !== "defense"), `${spec.name} draws a defender`);
    assert.equal(who.filter((p) => p.label === "Q").length, 1, `${spec.name} needs one quarterback`);

    // The formation is one of the 11-man sets, and the play stands where that set puts it.
    assert.ok(FORMATION_NAMES.includes(spec.formation), `${spec.name}: ${spec.formation} is not in the Formation library`);
    assert.ok(isElevenOnly(spec.formation), `${spec.name}: ${spec.formation} is not an 11-man set`);

    // Everyone but the quarterback has a line of his own (a route, a block or the ball).
    for (const p of who) {
      if (p.label === "Q") continue;
      assert.ok(
        lines(scene).some((l) => l.assignOf === p.id),
        `${spec.name}: ${p.label} has nothing to do`,
      );
    }

    // Nothing is drawn off the card.
    for (const p of who) {
      assert.ok(p.x >= 0 && p.x <= CANVAS_W && p.y >= 0 && p.y <= CANVAS_H, `${spec.name}: ${p.label} stands off the card`);
    }
    for (const l of lines(scene)) {
      for (const pt of l.points) {
        const x = l.x + pt.x;
        const y = l.y + pt.y;
        assert.ok(x >= 0 && x <= CANVAS_W && y >= 0 && y <= CANVAS_H, `${spec.name}: a line of ${l.name ?? "the play"} runs off the card`);
      }
    }

    // A held-back copy shows the formation only.
    const bare = starterFormationOnly(spec);
    assert.equal(players(bare).length, 11);
    assert.equal(bare.nodes.length, 11, `${spec.name}: the formation-only drawing still carries lines`);
  }
});

test("every 11-man starter says why it works, and a pass is graded against the 11-man looks", () => {
  for (const spec of STARTERS_11) {
    assert.ok((WHY_IT_WORKS[spec.n] ?? "").length > 20, `${spec.name} has no Why it works`);
    assert.ok(spec.description.length > 20, `${spec.name} has no description`);
    const best = bestAgainst(spec);
    if (spec.playType === "pass") {
      assert.equal(best.format, "11", `${spec.name} was not read as 11-man`);
      assert.ok(best.looks.length > 0, `${spec.name} beats no look in the Coverage check`);
    } else {
      assert.ok(best.words, `${spec.name} (a run) has no Best against line`);
    }
  }
});

test("Wes's 23 formations are offered for 11-man only, each with the personnel it is drawn in", () => {
  const eleven = FORMATION_NAMES.filter(isElevenOnly);
  assert.equal(eleven.length, 23);
  assert.equal(formationsFor("11").length, 34);
  for (const game of ["5v5", "7v7"] as const) {
    assert.ok(
      formationsFor(game).every((name) => !isElevenOnly(name)),
      `${game} lists an 11-man set`,
    );
  }
  for (const name of eleven) {
    const code = naturalPersonnel(name);
    assert.ok(code, `${name} names no personnel`);
    const placed = layoutFormation("11", code!, name);
    assert.equal(placed.length, 11, `${name} lines up ${placed.length}`);
  }
  // Every one of them has at least one starter play, so a coach sees it in use.
  const used = new Set(STARTERS_11.map((s) => s.formation));
  for (const name of eleven) assert.ok(used.has(name), `${name} has no starter play`);
});

test("Play intel and the Vault's filter name every formation in the library", () => {
  // `lib/types.ts` repeats the names so those two screens needn't load the drawings; this holds the lists in step.
  assert.deepEqual(ELEVEN_FORMATIONS, FORMATION_NAMES.filter(isElevenOnly));
  for (const name of FORMATION_NAMES) assert.ok(FORMATIONS.includes(name), `${name} is missing from FORMATIONS`);
  assert.equal(new Set(FORMATIONS).size, FORMATIONS.length, "a formation is listed twice");
  assert.ok(
    STOCK_FORMATIONS.every((name) => !isElevenOnly(name)),
    "an 11-man set is listed under Any game",
  );
});

test("the Ready-to-Go 11-Man Playbook is the 50 plays in order, numbered, with why each works", () => {
  assert.equal(ELEVEN_BOOK_SIZE, STARTERS_11.length);
  assert.deepEqual(ELEVEN_PLAYS, STARTERS_11);
  assert.deepEqual(READY_BOOK_NAMES, [ELEVEN_BOOK_NAME, READY_BOOK_NAME]);

  const first = elevenPlay(ELEVEN_PLAYS[0], 1, "Coach");
  assert.equal(first.name, "01 · Dallas Pro Iso");
  assert.equal(first.formation, "Dallas Pro");
  assert.deepEqual(first.tags.slice(0, 2), ["ready-to-go", "11-man"]);
  assert.match(first.description ?? "", /Why it works: /);
  assert.equal(players(first.scene).length, 11);
  assert.equal(elevenPlay(ELEVEN_PLAYS[49], 50, "Coach").name, `50 · ${ELEVEN_PLAYS[49].name}`);

  // A starter opened one at a time keeps its plain name and the starter tag.
  const copy = starterPlay(STARTERS_11[0]);
  assert.equal(copy.name, "Dallas Pro Iso");
  assert.deepEqual(copy.tags.slice(0, 2), ["starter", "11-man"]);
});

test("the free plan still opens only its five sample plays; the 11-man library comes with Head Coach", () => {
  assert.deepEqual(SAMPLE_STARTERS, [3, 9, 16, 43, 53]);
  for (const spec of STARTERS_11) {
    assert.equal(starterOpen(TIERS.free, spec.n), false, `${spec.name} is open on Sideline`);
    assert.equal(starterOpen(TIERS.solo, spec.n), true);
    assert.equal(starterOpen(TIERS.trial, spec.n), true);
    // A copy that reached a Sideline Vault (from a plan that ended) is kept but held back, by tag and name.
    assert.equal(heldBack(TIERS.free, starterPlay(spec)), true, `${spec.name}: a starter copy is not held back on Sideline`);
    assert.equal(heldBack(TIERS.solo, starterPlay(spec)), false);
  }
  const fromBook = elevenPlay(ELEVEN_PLAYS[0], 1, "Coach");
  assert.equal(heldBack(TIERS.free, fromBook), true);
  assert.equal(heldBack(TIERS.solo, fromBook), false);
});
