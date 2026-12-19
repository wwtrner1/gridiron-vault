/**
 * The Ready-to-Go 11-Man Playbook: every 11-man starter (the offense drawn from Wes's formations) as one
 * playbook, runs, passes and options in formation order. One tap copies all of them into a coach's Vault.
 *
 * Kept apart from `readyPlaybook.ts` so a screen that only offers the playbook (the Vault) doesn't download the
 * starters to show the button: import this file with `import()` when the coach presses it.
 */
import { STARTERS_11 } from "./starters11";
import { starterScene, type StarterSpec } from "./starters";
import { uid } from "./types";
import type { StoredPlay } from "./types";
import type { Tier } from "./plan";
import { ELEVEN_BOOK_NAME, fileReadyBook, readyRefusal, type AddResult } from "./readyPlaybook";

/** The playbook's plays, in the order they are filed. */
export const ELEVEN_PLAYS: StarterSpec[] = STARTERS_11;

const FORMATIONS = new Set(ELEVEN_PLAYS.map((s) => s.formation)).size;

/** One play of the playbook as a Vault play: numbered in the playbook's order, with why it works in its notes. */
export function elevenPlay(spec: StarterSpec, order: number, ownerName: string): StoredPlay {
  const why = spec.eleven?.why;
  return {
    id: uid("play"),
    ownerName,
    name: `${String(order).padStart(2, "0")} · ${spec.name}`,
    formation: spec.formation,
    playType: spec.playType,
    personnel: spec.personnel,
    description: why ? `${spec.description} Why it works: ${why}` : spec.description,
    tags: ["ready-to-go", ...spec.tags],
    isPublic: false,
    fieldView: "half",
    scene: starterScene(spec),
    preview: "",
    saveCount: 0,
    updatedAt: new Date().toISOString(),
    remote: false,
  };
}

/**
 * Copies the 11-man plays into the coach's Vault and files them in a playbook named "Ready-to-Go 11-Man
 * Playbook". Saved in this browser first; signed in, each play and the playbook also go to the coach's account.
 */
export async function addElevenPlaybook(opts: { tier: Tier; vaultSize: number; ownerName: string; signedIn: boolean }): Promise<AddResult> {
  const refusal = readyRefusal(opts.tier, opts.vaultSize, ELEVEN_PLAYS.length);
  if (refusal) return { ok: false, reason: refusal };
  const added = await fileReadyBook(
    ELEVEN_PLAYS.map((spec, i) => elevenPlay(spec, i + 1, opts.ownerName)),
    {
      name: ELEVEN_BOOK_NAME,
      description: `The 11-man offense: ${ELEVEN_PLAYS.length} runs, passes and options from ${FORMATIONS} formations, each with why it works in its coaching notes.`,
    },
    opts.signedIn,
    3,
  );
  return { ok: true, added };
}
