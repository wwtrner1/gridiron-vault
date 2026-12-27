/**
 * The two emails before a coach's Head Coach trial ends and the note after it runs out (netlify/billing/trialReminders.ts,
 * run daily by the scheduled function netlify/functions/trial-reminders.ts). On the in-memory database with Resend faked at the fetch level: the
 * early note a few days out and the last-day note each go once, only to coaches still on the trial, nothing goes (and
 * nothing is marked) while email is off, and a failed send is not tried again.
 *
 *   npm run test:server
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { randomUUID } from "node:crypto";

delete process.env.STRIPE_SECRET_KEY;
process.env.RESEND_API_KEY = "re_test_trial_reminders";
process.env.HUB_EMAIL_FROM = "GridIronVault <team@gridiron-vault.com>";

const { migrate, client } = await import("./fake-db.ts");
const { composeTrialEnded, composeTrialReminder, sendTrialReminders } = await import("../../netlify/billing/trialReminders.ts");

type Sent = { headers: Record<string, string>; body: { from: string; to: string[]; subject: string; text: string; reply_to?: string } };
let sent: Sent[] = [];
let refuse = false;
const realFetch = globalThis.fetch;
const HOUR = 3_600_000;

/** A coach straight into the database: on the trial with this many hours left, unless `plan` says otherwise. */
async function coach(hoursLeft: number, over: { plan?: string; sub?: string; name?: string; lapsed?: boolean } = {}) {
  const id = randomUUID();
  const email = `${id.slice(0, 8)}@example.com`;
  const ends = new Date(Date.now() + hoursLeft * HOUR);
  // lapsed: the API already dropped this coach to Sideline, as it does on the first visit after the trial runs out.
  await client.query(
    "insert into profiles (id, email, display_name, plan, trial_ends_at, stripe_subscription_id, trial_lapsed_at) values ($1, $2, $3, $4, $5, $6, $7)",
    [id, email, over.name ?? "Jane Coach", over.lapsed ? "free" : (over.plan ?? "trial"), over.lapsed ? null : ends, over.sub ?? null, over.lapsed ? ends : null],
  );
  return { id, email };
}

const to = (email: string) => sent.filter((s) => s.body.to.includes(email));

before(async () => {
  await migrate();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://api.resend.com/")) return realFetch(input, init);
    sent.push({ headers: { ...((init?.headers ?? {}) as Record<string, string>) }, body: JSON.parse(String(init?.body ?? "{}")) });
    return refuse ? new Response('{"message":"domain not verified"}', { status: 403 }) : new Response('{"id":"em_1"}', { status: 200 });
  }) as typeof fetch;
});

after(async () => {
  globalThis.fetch = realFetch;
  await client.close();
});

beforeEach(async () => {
  sent = [];
  refuse = false;
  process.env.RESEND_API_KEY = "re_test_trial_reminders";
  await client.query("delete from profiles");
});

describe("Trial reminder emails", () => {
  test("a few days out the early note goes once; on the last day the last note goes once", async () => {
    const jane = await coach(60);
    assert.deepEqual(await sendTrialReminders(), { soon: 1, last: 0, ended: 0 });
    assert.equal(to(jane.email).length, 1);
    const [early] = to(jane.email);
    assert.match(early.body.subject, /^Your GridIronVault trial ends \w+day, \w{3} \d+$/);
    assert.match(early.body.text, /^Hi Jane,/);
    assert.match(early.body.text, /Every play you saved stays\. Sideline holds 8 plays, 1 playbook and 1 Season Grid/);
    assert.match(early.body.text, /https:\/\/gridiron-vault\.com\/pricing/);
    assert.equal(early.body.reply_to, "support@gridiron-vault.com");
    assert.equal(early.headers["Idempotency-Key"], `trial-soon-${jane.id}`);
    // Billing isn't open in this run, so the email promises no charge date.
    assert.doesNotMatch(early.body.text, /charged/);

    // The next day's run sends nothing more.
    assert.deepEqual(await sendTrialReminders(new Date(Date.now() + 20 * HOUR)), { soon: 0, last: 0, ended: 0 });
    // Inside the last day, the last note.
    assert.deepEqual(await sendTrialReminders(new Date(Date.now() + 45 * HOUR)), { soon: 0, last: 1, ended: 0 });
    assert.equal(to(jane.email).length, 2);
    assert.match(to(jane.email)[1].body.subject, /^Your GridIronVault trial ends (today|tomorrow)$/);
    assert.match(to(jane.email)[1].body.text, /One more note comes when it ends, and that's all\./);
    assert.deepEqual(await sendTrialReminders(new Date(Date.now() + 50 * HOUR)), { soon: 0, last: 0, ended: 0 });
  });

  test("a coach first found inside the last day gets only the last note", async () => {
    const late = await coach(10);
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 1, ended: 0 });
    const row = (await client.query<Record<string, any>>("select trial_soon_email_at, trial_last_email_at from profiles where id = $1", [late.id])).rows[0];
    assert.ok(row.trial_soon_email_at && row.trial_last_email_at, "both marked, so the early note never follows");
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 0, ended: 0 });
  });

  test("nobody else gets one: a trial far from its end, one long over, a coach who picked a plan", async () => {
    await coach(5 * 24);
    await coach(-40);
    await coach(-40, { lapsed: true });
    await coach(30, { plan: "solo" });
    await coach(30, { sub: "sub_test_1" });
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 0, ended: 0 });
    assert.equal(sent.length, 0);
  });

  test("with email off nothing is sent or marked, so the note still goes once email is on", async () => {
    const jane = await coach(60);
    delete process.env.RESEND_API_KEY;
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 0, ended: 0, off: true });
    process.env.RESEND_API_KEY = "re_test_trial_reminders";
    assert.deepEqual(await sendTrialReminders(), { soon: 1, last: 0, ended: 0 });
    assert.equal(to(jane.email).length, 1);
  });

  test("a send Resend refuses is not tried again", async () => {
    await coach(60);
    refuse = true;
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 0, ended: 0 });
    refuse = false;
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 0, ended: 0 });
    assert.equal(sent.length, 1);
  });

  test("with billing open the email gives the first charge date and the founding spots left", () => {
    const now = new Date("2026-12-07T15:00:00Z");
    const ends = new Date("2026-12-10T02:00:00Z"); // Dec 9, 8 PM Central
    const early = composeTrialReminder("soon", { name: "Jane\nCoach", trialEndsAt: ends }, { now, billing: true, foundingLeft: 3 });
    assert.equal(early.subject, "Your GridIronVault trial ends Wednesday, Dec 9");
    assert.match(early.text, /You won't be charged until Wednesday, Dec 9, so you keep every trial day\./);
    assert.match(early.text, /3 spots are left\./);
    const last = composeTrialReminder("last", { name: "", trialEndsAt: ends }, { now: new Date("2026-12-09T15:00:00Z"), billing: true, foundingLeft: 0 });
    assert.equal(last.subject, "Your GridIronVault trial ends today");
    assert.match(last.text, /^Hi Coach,/);
    assert.match(last.text, /ends today at 8:00 PM Central\./);
    // Under 49 hours left, Stripe can't start the plan sooner, so the first charge is two days out.
    assert.match(last.text, /You won't be charged until Friday, Dec 11/);
    assert.doesNotMatch(last.text, /founding/);
  });

  test("the morning after a trial runs out, one note from Griddy, whether or not the coach came back", async () => {
    const away = await coach(-5, { name: "Ryan Coach" });
    const back = await coach(-20, { lapsed: true });
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 0, ended: 2 });
    const [note] = to(away.email);
    assert.equal(note.body.subject, "Your GridIronVault trial has ended. Your plays are safe");
    assert.match(note.body.text, /^Hi Ryan,/);
    assert.match(note.body.text, /your account is on Sideline now, which is free\. Every play you saved is still there\./);
    assert.match(note.body.text, /what would make GridIronVault worth it for your team\? Just reply\./);
    assert.match(note.body.text, /\nGriddy\nGridIronVault\n/);
    assert.equal(note.body.reply_to, "support@gridiron-vault.com");
    assert.equal(note.headers["Idempotency-Key"], `trial-ended-${away.id}`);
    assert.equal(to(back.email).length, 1);
    // Once each: the next run sends nothing more.
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 0, ended: 0 });
    assert.equal(sent.length, 2);
  });

  test("no ended note for a coach who picked Sideline or a plan, or a trial that ran out before the last run", async () => {
    await coach(-5, { sub: "sub_test_2" });
    await coach(-5, { plan: "solo" });
    const id = randomUUID();
    // Picked Sideline during the trial: plan free, trial end left behind, never lapsed.
    await client.query("insert into profiles (id, email, display_name, plan, trial_ends_at) values ($1, $2, 'Tim Coach', 'free', $3)", [
      id,
      "tim@example.com",
      new Date(Date.now() - 5 * HOUR),
    ]);
    await coach(-31);
    assert.deepEqual(await sendTrialReminders(), { soon: 0, last: 0, ended: 0 });
    assert.equal(sent.length, 0);
  });

  test("the ended note names the day it ended and the founding spots while billing is open", () => {
    const ended = composeTrialEnded({ name: "", trialEndsAt: new Date("2026-12-18T07:05:00Z") }, { billing: true, foundingLeft: 50 });
    assert.match(ended.text, /^Hi Coach,/);
    assert.match(ended.text, /ended Friday, Dec 18,/);
    assert.match(ended.text, /50 spots are left\./);
    assert.doesNotMatch(composeTrialEnded({ name: "Jo", trialEndsAt: new Date() }, { billing: false, foundingLeft: 50 }).text, /founding/);
  });
});
