// Checks that the live site answers after a production deploy.
//
// Why it exists: on 2026-12-24 a change put a react-router import on the API function's import
// graph. Netlify built it, called the deploy "ready" and published it, and every /api/* call
// answered 502 for almost four hours (no /api/me, so the owner's Admin link vanished too).
// Nothing alerted, because "ready" only means the files were uploaded, not that a function loads.
// Run by .github/workflows/post-deploy-check.yml on every push to main.
//
// 1. SHA set (a push): waits for Netlify's production deploy of that commit to be ready and
//    published, polling the site's deploys with NETLIFY_AUTH_TOKEN. A build that errors fails here
//    with Netlify's own message. A commit Netlify skipped (its ignore rule) is noted and the live
//    site is still checked. With no token, or a token Netlify refuses, it says so and waits a fixed
//    FALLBACK_WAIT_MS instead, so an expired token never hides an outage.
// 2. Asks the live site for what a coach's first request needs, retrying for PROBE_WAIT_MS because
//    a fresh deploy can take a moment to reach every edge:
//      /api/me   status 200 and a JSON body with a "user" key (null when signed out). It loads the
//                whole API function, which is the thing that broke.
//      /         status 200 and the app's #root (the page-metadata edge function and the shell).
//    Both ask for no-cache and carry a unique query, so a cached 200 can't hide a broken deploy.
//    Neither request signs in, sends a cookie or writes anything.
//
// Env: SITE_URL (default https://gridiron-vault.com), SITE_ID, NETLIFY_AUTH_TOKEN, SHA (blank:
// skip the deploy wait and just check the live site), and for tests NETLIFY_API, DEPLOY_WAIT_MS,
// POLL_MS, FALLBACK_WAIT_MS, PROBE_WAIT_MS, PROBE_EVERY_MS.
// Exit 0: the site answered. Exit 1: it didn't, or the deploy never went live.

import { appendFileSync } from "node:fs";

const SITE_URL = (process.env.SITE_URL || "https://gridiron-vault.com").replace(/\/+$/, "");
const API = process.env.NETLIFY_API || "https://api.netlify.com/api/v1";
const site = process.env.SITE_ID;
const token = process.env.NETLIFY_AUTH_TOKEN;
const sha = (process.env.SHA || "").trim();
const ms = (name, fallback) => (process.env[name] ? Number(process.env[name]) : fallback);
const DEPLOY_WAIT_MS = ms("DEPLOY_WAIT_MS", 15 * 60_000);
const POLL_MS = ms("POLL_MS", 15_000);
const FALLBACK_WAIT_MS = ms("FALLBACK_WAIT_MS", 4 * 60_000);
const PROBE_WAIT_MS = ms("PROBE_WAIT_MS", 2 * 60_000);
const PROBE_EVERY_MS = ms("PROBE_EVERY_MS", 10_000);
const REQUEST_MS = 20_000;

const sleep = (t) => new Promise((r) => setTimeout(r, t));
const short = (text, n = 300) => String(text ?? "").replace(/\s+/g, " ").slice(0, n);
const notes = [];

function say(line) {
  console.log(line);
  notes.push(line);
}

function finish(ok, headline) {
  const lines = [`### ${ok ? "Live site answers" : "Live site check FAILED"}`, "", headline, "", ...notes.map((n) => `- ${n}`)];
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  if (!ok) console.error(`::error title=Production check failed::${headline}`);
  process.exit(ok ? 0 : 1);
}

async function netlify(path) {
  const res = await fetch(API + path, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(REQUEST_MS),
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

// Resolves when the commit's production deploy is live; finish()es the run when it can't be.
async function waitForDeploy() {
  if (!sha) {
    say("No commit given, so the deploy wait is skipped and the live site is checked as it is.");
    return;
  }
  const short7 = sha.slice(0, 7);
  const fallback = async (why) => {
    console.log(`::warning title=Can't see Netlify's deploys::${why} Waiting ${Math.round(FALLBACK_WAIT_MS / 1000)} s instead, then checking the live site.`);
    say(`${why} Waited ${Math.round(FALLBACK_WAIT_MS / 1000)} s instead of watching the deploy.`);
    await sleep(FALLBACK_WAIT_MS);
  };
  if (!token) return fallback("NETLIFY_AUTH_TOKEN isn't set for this workflow.");
  if (!site) return fallback("SITE_ID isn't set.");

  const until = Date.now() + DEPLOY_WAIT_MS;
  let last = "no production deploy for this commit yet";
  for (;;) {
    let res;
    try {
      res = await netlify(`/sites/${site}/deploys?per_page=20`);
    } catch (e) {
      res = { status: 0, body: String(e?.message ?? e) };
    }
    if (res.status === 401 || res.status === 403) return fallback(`Netlify refused the token (HTTP ${res.status}).`);
    if (res.status >= 200 && res.status < 300 && Array.isArray(res.body)) {
      const deploy = res.body.find((d) => d.commit_ref === sha && d.context === "production");
      if (deploy) {
        if (deploy.state === "error") {
          finish(false, `Netlify's build of ${short7} failed: ${short(deploy.error_message || "no message given")}`);
        }
        if (deploy.skipped) {
          say(`Netlify skipped ${short7} (its ignore rule: nothing that ships changed), so the site is what it was. Checking it anyway.`);
          return;
        }
        if (deploy.state === "ready" && deploy.published_at) {
          say(`Netlify published deploy ${deploy.id} for ${short7} at ${deploy.published_at}.`);
          return;
        }
        last = `deploy ${deploy.id} is ${deploy.state}${deploy.state === "ready" ? ` but not published${deploy.locked ? " (publishing is locked)" : ""}` : ""}`;
      }
    } else {
      last = `Netlify's deploy list answered HTTP ${res.status}: ${short(typeof res.body === "string" ? res.body : JSON.stringify(res.body), 120)}`;
    }
    if (Date.now() + POLL_MS > until) {
      finish(false, `${short7} never went live within ${Math.round(DEPLOY_WAIT_MS / 60_000)} min: ${last}.`);
    }
    console.log(`Waiting for ${short7}: ${last}.`);
    await sleep(POLL_MS);
  }
}

async function get(path, query) {
  const url = `${SITE_URL}${path}${query}`;
  try {
    const res = await fetch(url, {
      headers: { "Cache-Control": "no-cache", "User-Agent": "gridiron-vault-deploy-check" },
      signal: AbortSignal.timeout(REQUEST_MS),
    });
    return { status: res.status, text: await res.text() };
  } catch (e) {
    return { status: 0, text: `no answer (${e?.cause?.code ?? e?.name ?? "error"}: ${e?.message ?? e})` };
  }
}

const CHECKS = [
  {
    name: "/api/me",
    path: "/api/me",
    ok(r) {
      if (r.status !== 200) return false;
      try {
        const body = JSON.parse(r.text);
        return body !== null && typeof body === "object" && "user" in body;
      } catch {
        return false;
      }
    },
  },
  {
    name: "/ (home page)",
    path: "/",
    ok: (r) => r.status === 200 && r.text.includes('id="root"'),
  },
];

async function probe() {
  const stamp = `check=${Date.now()}`;
  const results = [];
  for (const c of CHECKS) {
    const r = await get(c.path, `?${stamp}`);
    results.push({ check: c, r, ok: c.ok(r) });
  }
  return results;
}

await waitForDeploy();

const until = Date.now() + PROBE_WAIT_MS;
let results;
for (let attempt = 1; ; attempt++) {
  results = await probe();
  const line = results.map((x) => `${x.check.name} ${x.ok ? "ok" : x.r.status ? `HTTP ${x.r.status}` : "no answer"}`).join(" · ");
  console.log(`Check ${attempt}: ${line}`);
  if (results.every((x) => x.ok)) {
    say(`${SITE_URL}: ${line}.`);
    finish(true, `${SITE_URL} answered on check ${attempt}.`);
  }
  if (Date.now() + PROBE_EVERY_MS > until) break;
  await sleep(PROBE_EVERY_MS);
}

for (const x of results) {
  say(`${x.check.name}: ${x.ok ? "ok" : x.r.status ? `HTTP ${x.r.status}: ${short(x.r.text)}` : short(x.r.text)}`);
}
const bad = results.filter((x) => !x.ok).map((x) => x.check.name).join(" and ");
finish(false, `${bad} did not answer correctly on ${SITE_URL} for ${Math.round(PROBE_WAIT_MS / 1000)} s after the deploy.`);
