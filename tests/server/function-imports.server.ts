import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { test } from "node:test";

/**
 * What the Netlify functions load. The functions are not bundled: Netlify ships `node_modules` as they are, and for a
 * package with a `node` export condition it can leave out the file the runtime then asks for. On 2026-12-24 a
 * react-router import in src/lib/auth.tsx (reached by the API function through photo.ts, defense.ts, scene.ts, field.tsx
 * and brand.ts) made every /api call answer 502 with "Cannot find module .../react-router/dist/development/dom-export.js"
 * while the deploy still said "ready". Nothing a function loads may reach the router, so the browser-only code that uses
 * it stays out of lib files the server shares.
 */
const root = resolve(import.meta.dirname, "../..");
const ENTRIES = [
  "netlify/functions/api.ts",
  "netlify/functions/blog.ts",
  "netlify/functions/trial-reminders.ts",
  "netlify/edge-functions/blog-sitemap.ts",
  "netlify/edge-functions/page-metadata.ts",
];
const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx"];
const FORBIDDEN = /^react-router(-dom)?($|\/)/;

const resolveLocal = (from: string, spec: string): string | null => {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(from), spec.replace(/\.js$/, ""));
  return EXTENSIONS.map((e) => base + e).find((p) => existsSync(p) && statSync(p).isFile()) ?? null;
};

/** The modules a file loads at run time (type-only imports are gone once it is compiled). */
const importsOf = (file: string): string[] => {
  const source = readFileSync(file, "utf8");
  const found: string[] = [];
  const pattern =
    /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;'"]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
  for (let m = pattern.exec(source); m; m = pattern.exec(source)) found.push(m[1] ?? m[2] ?? m[3]);
  return found;
};

test("no function or edge function loads react-router, however far down its imports go", () => {
  const parent = new Map<string, string>();
  const seen = new Set<string>();
  const queue: string[] = [];
  for (const entry of ENTRIES) {
    const file = resolve(root, entry);
    assert.ok(existsSync(file), `${entry} is listed here but is not in the repo; update ENTRIES`);
    seen.add(file);
    queue.push(file);
  }
  const hits: string[] = [];
  while (queue.length) {
    const file = queue.shift()!;
    for (const spec of importsOf(file)) {
      if (FORBIDDEN.test(spec)) {
        const chain = [file];
        for (let c = file; parent.has(c); c = parent.get(c)!) chain.unshift(parent.get(c)!);
        hits.push(`${spec} <- ${chain.map((f) => relative(root, f)).join(" -> ")}`);
      }
      const next = resolveLocal(file, spec);
      if (next && !seen.has(next)) {
        seen.add(next);
        parent.set(next, file);
        queue.push(next);
      }
    }
  }
  assert.deepEqual(hits, [], `a function would load the router:\n${hits.join("\n")}`);
});
