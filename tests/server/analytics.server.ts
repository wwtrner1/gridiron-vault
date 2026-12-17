import assert from "node:assert/strict";
import { test } from "node:test";
import { scrubFor } from "../../src/lib/analytics";

/**
 * What HeyCatch is allowed to be sent (`lib/analytics.ts`). The SDK records the address and the clicked
 * element's text; these cases are the things that must never leave: sign-in codes, link codes and the
 * names on buttons of a screen that lists players.
 */
const view = (url: string, extra: Record<string, unknown> = {}) => ({
  event: "$pageview",
  properties: { $current_url: url, $pathname: new URL(url).pathname, ...extra },
});
const click = (text: string) => ({
  event: "$autocapture",
  properties: { $event_type: "click", $el_text: text, $elements: [{ tag_name: "button", $el_text: text }], $current_url: "https://gridiron-vault.com/roster" },
});

test("nothing after a # is sent, so a sign-in or reset code and a hand-off copy of the plays stay home", () => {
  for (const hash of ["#recovery_token=abc123", "#confirmation_token=xyz", "#invite_token=q", "#email_change_token=z", "#carry=H4sIAAAAAAAAA"]) {
    const out = scrubFor(view(`https://gridiron-vault.com/${hash}`), "/");
    assert.equal(out?.properties.$current_url, "https://gridiron-vault.com/", hash);
  }
  const ref = scrubFor(view("https://gridiron-vault.com/vault", { $referrer: "https://gridiron-vault.com/#recovery_token=abc" }), "/vault");
  assert.equal(ref?.properties.$referrer, "https://gridiron-vault.com/");
});

test("a player link or a family sign-up link goes out without its code", () => {
  const team = scrubFor(view("https://gridiron-vault.com/team/K3x9TqLm2w", { $initial_current_url: "https://gridiron-vault.com/team/K3x9TqLm2w?x=1" }), "/team/K3x9TqLm2w");
  assert.equal(team?.properties.$current_url, "https://gridiron-vault.com/team/:token");
  assert.equal(team?.properties.$pathname, "/team/:token");
  assert.equal(team?.properties.$initial_current_url, "https://gridiron-vault.com/team/:token?x=1");
  const join = scrubFor(view("https://gridiron-vault.com/join/AbC123"), "/join/AbC123");
  assert.equal(join?.properties.$current_url, "https://gridiron-vault.com/join/:token");
  // A code held deeper in the event (a list, a person property) is cut the same way.
  const deep = scrubFor(view("https://gridiron-vault.com/vault", { list: ["https://gridiron-vault.com/team/ZZZ#a"], $set: { last: { url: "/join/QQQ" } } }), "/vault");
  assert.deepEqual(deep?.properties.list, ["https://gridiron-vault.com/team/:token"]);
  assert.deepEqual(deep?.properties.$set, { last: { url: "/join/:token" } });
});

test("a click on a screen that lists people is not recorded, a page view of it is", () => {
  for (const path of ["/roster", "/roster/text", "/front-office", "/assignments", "/team/K3x9TqLm2w", "/join/AbC123", "/account", "/admin"]) {
    assert.equal(scrubFor(click("Jordan Smith #12"), path), null, path);
  }
  for (const path of ["/roster", "/front-office", "/team/K3x9TqLm2w"]) {
    assert.equal(scrubFor(view(`https://gridiron-vault.com${path}`), path)?.event, "$pageview", path);
  }
});

test("clicks elsewhere, and screens that only start with the same letters, are kept", () => {
  for (const path of ["/", "/vault", "/build/abc", "/playbooks", "/wristbands", "/pricing", "/rosterish", "/accounting"]) {
    assert.equal(scrubFor(click("Save"), path)?.event, "$autocapture", path);
  }
});

test("the event comes back whole: other properties, numbers and a null event", () => {
  const out = scrubFor(view("https://gridiron-vault.com/vault", { $screen_width: 1366, $browser: "Chrome", nested: { ok: true, n: 3 } }), "/vault");
  assert.equal(out?.properties.$screen_width, 1366);
  assert.equal(out?.properties.$browser, "Chrome");
  assert.deepEqual(out?.properties.nested, { ok: true, n: 3 });
  assert.equal(scrubFor(null, "/vault"), null);
});
