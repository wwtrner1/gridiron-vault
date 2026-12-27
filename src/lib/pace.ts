/*
 * How fast Run play moves a player, in yards a second. The old speed was a
 * fixed number of canvas pixels, so the same route ran at a different real
 * speed on the half field, the full field, the red zone and the flag field.
 * Pace is in yards and Run play turns it into pixels with the field's own
 * `yardScale`, so a 10-yard route takes the same time on every field.
 *
 * "Youth" is the speed the Coverage check and the Film Room already use for a
 * route (6 yards a second), so a play that runs here runs at the pace its
 * lesson shows. The faster paces are for older players.
 */

export const PACES = [
  { id: "youth", label: "Youth", yps: 6, hint: "About a 7-second 40. The Film Room and Coverage check run at this pace." },
  { id: "high", label: "High school", yps: 7.5, hint: "About a 5.9-second 40." },
  { id: "college", label: "College", yps: 8.5, hint: "About a 5.2-second 40." },
  { id: "pro", label: "Pro", yps: 9.5, hint: "About a 4.6-second 40." },
] as const;

export type PaceId = (typeof PACES)[number]["id"];

export const DEFAULT_PACE: PaceId = "youth";

export const isPace = (v: unknown): v is PaceId => PACES.some((p) => p.id === v);

/** Yards a second for a pace; the default for anything unknown. */
export const paceYards = (id: unknown): number => (PACES.find((p) => p.id === id) ?? PACES[0]).yps;

/** The speeds a coach can slow or quicken the whole play to, as a share of the pace. */
export const RATES = [0.25, 0.5, 1, 1.5, 2] as const;
export type Rate = (typeof RATES)[number];

/** "0.5×", "1×", "1.5×". */
export const rateLabel = (r: number) => `${r}×`;
