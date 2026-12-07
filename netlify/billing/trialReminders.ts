import { and, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { profiles } from "../../db/schema.js";
import { firstChargeAt, TIERS, TRIAL_DAYS } from "../../src/lib/plan.js";
import { SUPPORT_EMAIL } from "../../src/lib/site.js";
import { sendNotice } from "../front-office/send.js";
import { billingOn, foundingState } from "./stripe.js";

/**
 * Two emails before a coach's Head Coach trial ends: one a few days out (day 11 of 14) and one on the last day. Before
 * these, the trial ran out with no word at all: the only nudge was the side rail, which a coach who stopped opening the
 * app never sees. The scheduled function netlify/functions/trial-reminders.ts runs this once a day.
 *
 * Each email goes once: its column on the profile is stamped before the send (so two runs can't both send it) and
 * Resend's Idempotency-Key drops a repeat. A coach who already picked a plan is no longer on "trial", so they get
 * neither. Off, and nothing stamped, until `RESEND_API_KEY` and a sender (`TRIAL_EMAIL_FROM`, else `HUB_EMAIL_FROM`)
 * are set, so switching email on later still reaches coaches whose trial is ending then. Replies go to SUPPORT_EMAIL.
 */

const HOUR = 3_600_000;
/** The early email goes when the trial has this many hours left or fewer (but more than a day): day 11 of 14 or 12. */
export const SOON_HOURS = 72;
/** The last-day email goes when the trial has this many hours left or fewer. */
export const LAST_HOURS = 24;

const env = (k: string) => process.env[k]?.trim() ?? "";
const fromAddress = () => env("TRIAL_EMAIL_FROM") || env("HUB_EMAIL_FROM");

/** Someone else's text on one line: a name can't reshape the email. */
const oneLine = (s: string, max = 40) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);

const centralDay = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "long", month: "short", day: "numeric" }).format(d);
const centralTime = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }).format(d);
const centralDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(d);

export type ReminderKind = "soon" | "last";

export function composeTrialReminder(
  kind: ReminderKind,
  coach: { name: string; trialEndsAt: Date },
  opts: { now: Date; billing: boolean; foundingLeft: number },
): { subject: string; text: string } {
  const first = oneLine(coach.name).split(" ")[0];
  const ends = coach.trialEndsAt;
  const when =
    kind === "soon"
      ? centralDay(ends)
      : `${centralDate(ends) === centralDate(opts.now) ? "today" : "tomorrow"} at ${centralTime(ends)} Central`;
  const free = TIERS.free;
  const lines = [
    `Hi ${first || "Coach"},`,
    "",
    `Your ${TRIAL_DAYS}-day Head Coach trial on GridIronVault ends ${when}.`,
    "",
    `After that your account moves to ${free.name}, which is free. Every play you saved stays. ${free.name} holds ${free.playLimit} plays, ${free.playbookLimit} playbook and ${free.gridLimit} Season Grid, and the Head Coach tools lock until you pick a plan.`,
  ];
  if (opts.billing) {
    lines.push("", `To keep Head Coach, pick a plan now. You won't be charged until ${centralDay(firstChargeAt(ends, opts.now))}, so you keep every trial day.`);
    if (opts.foundingLeft > 0)
      lines.push(
        "",
        `The founding rate is still open: Head Coach at $9 a month for as long as you stay, for the first 50 coaches. ${opts.foundingLeft} ${opts.foundingLeft === 1 ? "spot is" : "spots are"} left.`,
      );
  }
  lines.push(
    "",
    "Plans: https://gridiron-vault.com/pricing",
    "",
    "Questions? Reply to this email.",
    "",
    "GridIronVault",
    "",
    kind === "soon"
      ? "You get this because you started a GridIronVault trial. One more note comes on its last day, and that's all."
      : "You get this because you started a GridIronVault trial. This is the last note about it.",
  );
  const subject = kind === "soon" ? `Your GridIronVault trial ends ${centralDay(ends)}` : `Your GridIronVault trial ends ${when.replace(/ at .*/, "")}`;
  return { subject, text: lines.join("\n") };
}

let warned = false;

/**
 * Sends whichever reminders are due now. Answers how many of each went; never throws for one coach's failed send
 * (that coach is stamped and not retried, like the new-signup notice).
 */
export async function sendTrialReminders(now: Date = new Date()): Promise<{ soon: number; last: number; off?: true }> {
  const from = fromAddress();
  if (!from || !env("RESEND_API_KEY")) {
    if (!warned) console.warn("Trial reminder emails are off: set RESEND_API_KEY and HUB_EMAIL_FROM (or TRIAL_EMAIL_FROM) in Netlify.");
    warned = true;
    return { soon: 0, last: 0, off: true };
  }
  const due = await db
    .select({ id: profiles.id, email: profiles.email, name: profiles.displayName, trialEndsAt: profiles.trialEndsAt, soonAt: profiles.trialSoonEmailAt, lastAt: profiles.trialLastEmailAt })
    .from(profiles)
    .where(
      and(
        eq(profiles.plan, "trial"),
        gt(profiles.trialEndsAt, now),
        lte(profiles.trialEndsAt, new Date(now.getTime() + SOON_HOURS * HOUR)),
        isNull(profiles.stripeSubscriptionId),
        isNull(profiles.suspendedAt),
      ),
    );
  if (!due.length) return { soon: 0, last: 0 };
  const billing = billingOn();
  const foundingLeft = billing ? (await foundingState()).left : 0;
  const out = { soon: 0, last: 0 };
  for (const coach of due) {
    if (!coach.trialEndsAt) continue;
    const left = coach.trialEndsAt.getTime() - now.getTime();
    const kind: ReminderKind | null = left <= LAST_HOURS * HOUR ? (coach.lastAt ? null : "last") : coach.soonAt ? null : "soon";
    if (!kind) continue;
    // Stamp first: only the run that changes the row sends. The last-day email also stands in for an early one never sent.
    const column = kind === "last" ? profiles.trialLastEmailAt : profiles.trialSoonEmailAt;
    const claimed = await db
      .update(profiles)
      .set(kind === "last" ? { trialLastEmailAt: now, trialSoonEmailAt: sql`coalesce(${profiles.trialSoonEmailAt}, ${now.toISOString()}::timestamp)` } : { trialSoonEmailAt: now })
      .where(and(eq(profiles.id, coach.id), isNull(column)))
      .returning({ id: profiles.id });
    if (!claimed.length) continue;
    const { subject, text } = composeTrialReminder(kind, { name: coach.name, trialEndsAt: coach.trialEndsAt }, { now, billing, foundingLeft });
    const sent = await sendNotice({ from, to: [coach.email], subject, text, replyTo: SUPPORT_EMAIL, idempotencyKey: `trial-${kind}-${coach.id}` });
    if (sent === "sent") out[kind]++;
  }
  return out;
}
