import assert from "node:assert/strict";
import { test } from "node:test";
import { FLAG_LOOKS, SEVEN_LOOKS, SEVEN_NAME } from "../../src/lib/defense";
import { formatOf, gameOf, LOOKS } from "../../src/lib/coverage";
import { lookName, lookScene, lookValue, parseLook } from "../../src/lib/overlay";
import { DEFENSE_TOKENS, OFFENSE_TOKENS } from "../../src/lib/presets";
import { defaultFormation, setupScene, type SetupChoice } from "../../src/lib/playSetup";
import type { PlayerNode, Scene } from "../../src/lib/types";

/**
 * The Designer's Opponent front follows the game the play is drawn for (a line or nine players is 11-man, six or
 * more is 7-on-7, fewer is 5-on-5), not the coach's rule set. `gameOf` reads that from the field, and the 7-on-7
 * coverages are real overlay looks now (`look:seven|…`) so the Opponent front and the Coverage check can both
 * lay them under the play.
 *
 *   npm run test:server
 */
const TOKENS = [...OFFENSE_TOKENS, ...DEFENSE_TOKENS];
const choice = (personnel: string): SetupChoice => ({ name: "t", personnel, formation: defaultFormation(personnel), view: "half", pov: "offense", book: "", newBook: "" });
const made = (personnel: string): Scene => setupScene(choice(personnel), TOKENS).scene;
const count = (s: Scene, side: PlayerNode["side"]) => s.nodes.filter((n) => n.kind === "player" && (n as PlayerNode).side === side).length;

test("the game comes from the players on the field", () => {
  assert.equal(gameOf(made("11 personnel")), "11");
  assert.equal(gameOf(made("7v7 offense")), "7v7");
  // A guard on the line is an 11-man trait (the Coverage check reads it the same way), so the 8-man set with its two guards is 11-man.
  assert.equal(gameOf(made("8-man offense")), "11");
  assert.equal(gameOf(made("6-man offense")), "7v7");
  assert.equal(gameOf(made("5-on-5 offense")), "5v5");
  // It agrees with the Coverage check's own read wherever there is an offense to read.
  for (const p of ["11 personnel", "7v7 offense", "5-on-5 offense"]) assert.equal(gameOf(made(p)), formatOf(made(p)), p);
});

test("a bare field says nothing yet, so the coach's rule set still decides", () => {
  const blank = made("5-on-5 offense");
  assert.equal(gameOf({ ...blank, nodes: [] }), null);
  // A token or two is not a game.
  assert.equal(gameOf({ ...blank, nodes: blank.nodes.slice(0, 2) }), null);
  assert.equal(gameOf({ ...blank, nodes: blank.nodes.slice(0, 3) }), null);
  assert.equal(gameOf({ ...blank, nodes: blank.nodes.slice(0, 4) }), "5v5");
});

test("a play with a line is 11-man even with few players, and a defense drawn alone reads by head count", () => {
  const defenders = (n: number): Scene => {
    const d = made("Base 4-3").nodes.filter((x) => x.kind === "player" && (x as PlayerNode).side === "defense");
    return { ...made("5-on-5 offense"), nodes: d.slice(0, n) };
  };
  const base = made("Base 4-3");
  // The defensive setups come with a scout offense; take it away to read the defense alone.
  const alone = { ...base, nodes: base.nodes.filter((n) => !(n.kind === "player" && (n as PlayerNode).side === "offense")) };
  assert.equal(count(alone, "offense"), 0);
  assert.equal(gameOf(alone), "11");
  assert.equal(gameOf(defenders(7)), "7v7");
  assert.equal(gameOf(defenders(5)), "5v5");
  assert.equal(gameOf(defenders(2)), null);
});

test("each game's looks are overlay values that read back, and every look has one", () => {
  for (const l of SEVEN_LOOKS) {
    const v = lookValue({ kind: "seven", look: l });
    assert.equal(v, `look:seven|${l}`);
    assert.deepEqual(parseLook(v), { kind: "seven", look: l });
    assert.equal(lookName({ kind: "seven", look: l }), SEVEN_NAME[l]);
  }
  assert.equal(SEVEN_NAME.Man, "Cover 0 (all man)");
  assert.equal(parseLook("look:seven|Cover 9"), null, "an unknown 7-on-7 look is refused");
  for (const l of FLAG_LOOKS) assert.deepEqual(parseLook(lookValue({ kind: "flag", look: l })), { kind: "flag", look: l });
  assert.deepEqual(parseLook("look:4-3|Cover 2"), { kind: "front", front: "4-3", coverage: "Cover 2" });
  // The Coverage check's looks all carry an overlay now (the 7-on-7 ones didn't), so "Show … on the field" is there for every format.
  for (const look of Object.values(LOOKS).flat()) assert.ok(look.overlay && parseLook(look.overlay), `${look.id} has no overlay value`);
});

test("a 7-on-7 look lays seven defenders and no rusher under the play", () => {
  const scene = made("7v7 offense");
  for (const l of SEVEN_LOOKS) {
    const under = lookScene(scene, { kind: "seven", look: l }, 100);
    const defenders = under.nodes.filter((n): n is PlayerNode => n.kind === "player" && n.side === "defense");
    assert.equal(defenders.length, 7, l);
    // No rush in 7-on-7: nobody carries a line to the quarterback.
    assert.equal(under.nodes.filter((n) => n.kind === "path" && (n as { style?: string }).style === "solid").length, 0, `${l} draws a solid defender line`);
  }
  // The check above means something: a 5-on-5 look with a rusher does draw a solid line.
  const flag = lookScene(made("5-on-5 offense"), { kind: "flag", look: "1 rush · Cover 3" }, 100);
  assert.ok(flag.nodes.some((n) => n.kind === "path" && (n as { style?: string }).style === "solid"), "the flag rusher's line is solid");
});
