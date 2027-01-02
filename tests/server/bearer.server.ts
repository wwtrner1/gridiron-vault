/**
 * A coach whose sign-in cookie never arrived (2026-12-27, a new coach's iPhone): the call also carries the sign-in in
 * `Authorization`, Identity is asked about that token, and the first automatic saves go through. No token, a refused
 * one, one that isn't a sign-in, or Identity being down is still "Sign in", and the cookie's coach always wins.
 *
 *   npm run test:server
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { randomUUID } from "node:crypto";

delete process.env.TRIAL_SIGNUPS;
delete process.env.STRIPE_SECRET_KEY;
delete process.env.RESEND_API_KEY;

const { migrate, client } = await import("./fake-db.ts");
const { signInAs } = await import("./fake-identity.ts");
const { default: api } = await import("../../netlify/functions/api.ts");

const GOOD = "aaaa.bbbb.cccc";
const coach = { id: randomUUID(), email: "newcoach@example.com", confirmed_at: "2026-12-28T00:04:42Z", app_metadata: { provider: "email" }, user_metadata: { full_name: "Coach New" } };
const realFetch = globalThis.fetch;
const realUrl = process.env.URL;
let asked: string[] = [];
let down = false;

async function call(method: string, path: string, authorization?: string, body?: unknown) {
  const res = await api(
    new Request(`https://gridiron-vault.com/api/${path}`, {
      method,
      headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  return { status: res.status, data: (await res.json().catch(() => null)) as any };
}

before(async () => {
  await migrate();
  process.env.URL = "https://gridiron-vault.com";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.includes("/.netlify/identity/")) return realFetch(input, init);
    asked.push(url);
    if (down) throw new Error("Identity unreachable");
    const ok = new Headers(init?.headers).get("authorization") === `Bearer ${GOOD}`;
    return ok ? Response.json(coach) : Response.json({ code: 401, msg: "Invalid token" }, { status: 401 });
  }) as typeof fetch;
});

beforeEach(() => {
  signInAs(null);
  asked = [];
  down = false;
});

after(async () => {
  globalThis.fetch = realFetch;
  if (realUrl === undefined) delete process.env.URL;
  else process.env.URL = realUrl;
  await client.close();
});

const vault = { drills: [], deleted: [], favorites: [], favoritesAt: "", script: null, scriptAt: "" };

test("with no cookie, the sign-in sent with the call saves the practice plan and the wristbands", async () => {
  assert.equal((await call("PUT", "practice", `Bearer ${GOOD}`, { vault })).status, 200);
  assert.equal((await call("PUT", "wristband-setups", `Bearer ${GOOD}`, { setups: { setups: [], deleted: [] } })).status, 200);
  const me = await call("GET", "me", `Bearer ${GOOD}`);
  assert.deepEqual(me.data.user, { id: coach.id, email: coach.email, name: "Coach New" });
  assert.equal(me.data.owner, false);
  assert.ok(asked.every((u) => u === "https://gridiron-vault.com/.netlify/identity/user"));
});

test("no token, a refused one, something else in the header, or Identity down is still signed out", async () => {
  assert.equal((await call("PUT", "practice", undefined, { vault })).status, 401);
  assert.equal((await call("PUT", "practice", "Basic abc", { vault })).status, 401);
  assert.equal(asked.length, 0);
  assert.equal((await call("PUT", "practice", "Bearer x.y.z", { vault })).status, 401);
  down = true;
  assert.equal((await call("PUT", "practice", `Bearer ${GOOD}`, { vault })).status, 401);
});

test("the cookie's coach wins and Identity isn't asked again", async () => {
  const other = { id: randomUUID(), email: "other@example.com" };
  signInAs(other);
  const me = await call("GET", "me", `Bearer ${GOOD}`);
  assert.equal(me.data.user.id, other.id);
  assert.equal(asked.length, 0);
});
