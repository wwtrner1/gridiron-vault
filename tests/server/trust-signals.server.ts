/**
 * The trust signals on the public pages (a site audit's "trust signals and social proof" finding, 2026-12-17): what
 * src/lib/trust.ts lets the home page say, and the real counts behind GET /api/stats.
 *
 *   npm run test:server
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { randomUUID } from "node:crypto";

delete process.env.TRIAL_SIGNUPS;
delete process.env.STRIPE_SECRET_KEY;

const { migrate, client } = await import("./fake-db.ts");
const { signInAs } = await import("./fake-identity.ts");
const { default: api } = await import("../../netlify/functions/api.ts");
const trust = await import("../../src/lib/trust.ts");

async function call(method: string, path: string, body?: unknown) {
  const res = await api(
    new Request(`https://gridiron-vault.com/api/${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  const text = await res.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* empty */
  }
  return { status: res.status, data, headers: res.headers };
}

const play = (name: string, tags: string[] = []) => ({ name, tags, scene: { version: 2, nodes: [] } });

/** A signed-in coach on `plan` with `own` plays of their own and `copies` plays tagged `copyTag`. */
async function coach(plan: string, own: number, copies = 0, copyTag = "starter") {
  const id = randomUUID();
  signInAs({ id, email: `${id.slice(0, 8)}@example.com` });
  await call("GET", "me");
  await client.query("update profiles set plan = $1 where id = $2", [plan, id]);
  for (let i = 0; i < own; i++) assert.equal((await call("POST", "plays", play(`Own ${i}`, ["trips"]))).status, 201);
  for (let i = 0; i < copies; i++) assert.equal((await call("POST", "plays", play(`Copy ${i}`, [copyTag]))).status, 201);
  return id;
}

before(async () => {
  await migrate();
});

after(async () => {
  await client.close();
});

describe("what the home page may say", () => {
  test("a number shows only at or over its floor, with the words after it", () => {
    assert.deepEqual(trust.usageLines(null), []);
    assert.deepEqual(trust.usageLines({ coaches: 9, plays: 99 }), []);
    assert.deepEqual(trust.usageLines({ coaches: 10, plays: 99 }), [{ value: "10", text: "coaches saved plays here this week" }]);
    assert.deepEqual(trust.usageLines({ coaches: 2, plays: 1234 }), [{ value: "1,234", text: "plays saved by coaches" }]);
    assert.equal(trust.usageLines({ coaches: 40, plays: 5000 }).length, 2);
  });

  test("the server's answer is used only when both counts are whole numbers", () => {
    assert.deepEqual(trust.cleanStats({ coaches: 3, plays: 7 }), { coaches: 3, plays: 7 });
    for (const bad of [null, undefined, "x", 4, {}, { coaches: 3 }, { coaches: "3", plays: 7 }, { coaches: -1, plays: 7 }, { coaches: 1.5, plays: 7 }, { coaches: 1, plays: Infinity }]) {
      assert.equal(trust.cleanStats(bad), null, JSON.stringify(bad));
    }
  });

  test("nothing is invented: the lists start empty and the founder has no picture or story yet", () => {
    assert.deepEqual(trust.shownTestimonials(trust.TESTIMONIALS), []);
    assert.deepEqual(trust.shownMentions(trust.MENTIONS), []);
    assert.deepEqual(trust.shownReviews(trust.REVIEWS), []);
    assert.equal(trust.founderPhoto(trust.FOUNDER), "");
    assert.deepEqual(trust.founderStory(trust.FOUNDER), []);
    assert.deepEqual(trust.FOUNDER.links, []);
  });

  test("a testimonial shows only when it is cleared and complete, three at most, picture only from this site", () => {
    const t = (over: Partial<import("../../src/lib/trust.ts").Testimonial> = {}) => ({ quote: "Drew 14 plays and printed wristbands the same night.", name: "Dana", role: "Head coach, 10U flag", permission: true as const, ...over });
    assert.equal(trust.shownTestimonials([t()]).length, 1);
    assert.equal(trust.shownTestimonials([t({ quote: "  " })]).length, 0);
    assert.equal(trust.shownTestimonials([t({ name: "" })]).length, 0);
    assert.equal(trust.shownTestimonials([t({ role: " " })]).length, 0);
    assert.equal(trust.shownTestimonials([t({ permission: false as unknown as true })]).length, 0);
    assert.equal(trust.shownTestimonials([t(), t(), t(), t(), t()]).length, 3);
    assert.equal(trust.shownTestimonials([t({ photo: "/voices/dana.webp" })])[0].photo, "/voices/dana.webp");
    assert.equal(trust.shownTestimonials([t({ photo: "https://elsewhere.example/dana.jpg" })])[0].photo, undefined);
  });

  test("a mention shows only with a name, an https address and a real day, newest first", () => {
    const m = (over: Partial<import("../../src/lib/trust.ts").Mention> = {}) => ({ label: "Flag Football Coach newsletter", href: "https://example.com/post", date: "2026-12-01", ...over });
    assert.equal(trust.shownMentions([m({ href: "http://example.com" })]).length, 0);
    assert.equal(trust.shownMentions([m({ label: " " })]).length, 0);
    assert.equal(trust.shownMentions([m({ date: "last week" })]).length, 0);
    assert.equal(trust.shownMentions([m({ date: "2026-13-45" })]).length, 0);
    assert.deepEqual(
      trust.shownMentions([m({ label: "Old", date: "2026-11-02" }), m({ label: "New", date: "2026-12-09" })]).map((x) => x.label),
      ["New", "Old"],
    );
    assert.equal(trust.monthYear("2026-12-09"), "December 2026");
    assert.equal(trust.monthYear("nope"), "");
  });
});

describe("ratings from a review site", () => {
  const r = (over: Partial<import("../../src/lib/trust.ts").Review> = {}) => ({
    label: "Product Hunt",
    href: "https://example.com/products/gridironvault",
    rating: 4.8,
    count: 12,
    date: "2026-12-10",
    ...over,
  });

  test("a rating shows only with a name, an https page, a real day, a rating from 1 to 5 and enough reviews behind it", () => {
    assert.equal(trust.shownReviews([r()]).length, 1);
    assert.equal(trust.shownReviews([r({ label: " " })]).length, 0);
    assert.equal(trust.shownReviews([r({ href: "http://example.com/x" })]).length, 0);
    assert.equal(trust.shownReviews([r({ date: "last week" })]).length, 0);
    assert.equal(trust.shownReviews([r({ rating: 0 })]).length, 0);
    assert.equal(trust.shownReviews([r({ rating: 5.2 })]).length, 0);
    assert.equal(trust.shownReviews([r({ rating: Number.NaN })]).length, 0);
    assert.equal(trust.shownReviews([r({ count: 1.5 })]).length, 0);
    assert.equal(trust.shownReviews([r({ count: trust.REVIEW_FLOOR - 1 })]).length, 0, "one happy coach is not a rating");
    assert.equal(trust.shownReviews([r({ count: trust.REVIEW_FLOOR })]).length, 1);
  });

  test("newest reading first, three at most", () => {
    const list = [r({ label: "Old", date: "2026-11-02" }), r({ label: "New", date: "2026-12-09" }), r({ label: "Mid", date: "2026-11-20" }), r({ label: "Older", date: "2026-10-31" })];
    assert.deepEqual(trust.shownReviews(list).map((x) => x.label), ["New", "Mid", "Old"]);
  });

  test("the words give the rating to one decimal, rounded down never up, and the count with its commas", () => {
    assert.equal(trust.ratingWords({ rating: 4.8, count: 12 }), "4.8 out of 5 from 12 reviews");
    assert.equal(trust.ratingWords({ rating: 4.86, count: 1340 }), "4.8 out of 5 from 1,340 reviews");
    assert.equal(trust.ratingWords({ rating: 5, count: 30 }), "5.0 out of 5 from 30 reviews");
    assert.equal(trust.ratingWords({ rating: 4.99, count: 8 }), "4.9 out of 5 from 8 reviews");
  });
});

describe("GET /api/stats", () => {
  test("an empty database answers zeros, with no sign-in and a short cache", async () => {
    signInAs(null);
    const res = await call("GET", "stats");
    assert.equal(res.status, 200);
    assert.deepEqual(res.data, { coaches: 0, plays: 0 });
    assert.match(res.headers.get("cache-control") ?? "", /public, max-age=\d+/);
  });

  test("counts coaches' own plays, and coaches who changed one this week, and nothing else", async () => {
    // Two coaches draw their own plays; one of the two last touched theirs a month ago.
    const active = await coach("solo", 3);
    const lapsed = await coach("free", 2);
    await client.query("update plays set updated_at = now() - interval '30 days' where owner_id = $1", [lapsed]);

    // Copies of the starters and the Ready-to-Go playbook were not drawn by the coach.
    await coach("solo", 0, 4, "starter");
    await coach("solo", 0, 4, "ready-to-go");

    // The owner's testing and a switched-off account never count.
    await coach("master", 5);
    const off = await coach("free", 5);
    await client.query("update profiles set suspended_at = now() where id = $1", [off]);

    signInAs(null);
    const res = await call("GET", "stats");
    assert.equal(res.status, 200);
    assert.deepEqual(res.data, { coaches: 1, plays: 5 }, `${active} drew 3, ${lapsed} drew 2 a month ago`);
  });

  test("a coach who changes a play this week joins the count; only whole numbers leave the database", async () => {
    const id = await coach("free", 1);
    signInAs(null);
    const res = await call("GET", "stats");
    assert.deepEqual(Object.keys(res.data).sort(), ["coaches", "plays"]);
    assert.equal(res.data.coaches, 2, `${id} is the second coach active this week`);
    assert.equal(res.data.plays, 6);
  });
});
