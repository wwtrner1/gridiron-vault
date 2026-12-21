import { scrubEvent } from "./analytics";
import { optedOut } from "./visits";

/**
 * HeyCatch product analytics, loaded as its own file so the SDK (about 90 kB gzipped) is not part of the
 * first download. `startAnalytics()` is called once, first thing in `main.tsx`, and every later call
 * (`withAnalytics`) waits on the same load, so the SDK is started exactly once and a sign-in that happens
 * before it arrives is told to it right after.
 *
 * HeyCatch's own guide asks for a plain import at the top of the entry file. Wes chose a faster first
 * load over that (2026-12-20), so the one thing to know is the cost: a click or a page view in the first
 * moments, before this file arrives, is not recorded. Nothing else changes: same project key, same
 * `scrubEvent`, same Do Not Track handling.
 */
type Analytics = (typeof import("@heycatch/sdk"))["analytics"];

let started: Promise<Analytics | null> | null = null;

/** Starts the SDK (once) and answers with it, or with null when the file couldn't be loaded. */
export function startAnalytics(): Promise<Analytics | null> {
  started ??= import("@heycatch/sdk")
    .then(({ analytics }) => {
      // The project key is a public one. Nothing starts when the browser sends Do Not Track or Global Privacy
      // Control, and scrubEvent (lib/analytics.ts) holds back sign-in codes, link codes and clicks on screens
      // that list people.
      analytics.init({
        projectKey: "hck_pk_Z8Qg42B8QGicD-r8tUSB5gZqWyP6XIZs",
        install: { framework: "vite-react", frameworkVersion: "19", agent: "claude-code" },
        optOutCapturingByDefault: optedOut(),
        beforeSend: scrubEvent,
      });
      return analytics;
    })
    .catch(() => {
      // No signal or a blocked file: the app works the same without analytics. Try again on the next call.
      started = null;
      return null;
    });
  return started;
}

/** Runs `run` with the SDK once it has loaded; does nothing when it never does. */
export function withAnalytics(run: (analytics: Analytics) => void): void {
  void startAnalytics().then((analytics) => {
    if (analytics) run(analytics);
  });
}
