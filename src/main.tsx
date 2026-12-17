import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { analytics } from "@heycatch/sdk";
import { AuthProvider } from "./lib/auth";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { scrubEvent } from "./lib/analytics";
import { optedOut } from "./lib/visits";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/global.css";
import "./styles/griddy.css";
import "./styles/team.css";
// Catch the browser's install prompt early, whichever page the coach lands on.
import "./lib/install";

// On the old netlify.app address public/handoff.js is packing this browser's plays and forwarding to
// gridiron-vault.com; the app stays asleep there so it can't write over what is being carried.
const handingOff = (window as unknown as { __g1vHandoff?: boolean }).__g1vHandoff === true;

if (!handingOff) {
  // HeyCatch product analytics: started once, before the app draws, so the first page view counts. The project key
  // is a public one. Nothing starts when the browser sends Do Not Track or Global Privacy Control, and
  // scrubEvent (lib/analytics.ts) holds back sign-in codes, link codes and clicks on screens that list people.
  analytics.init({
    projectKey: "hck_pk_Z8Qg42B8QGicD-r8tUSB5gZqWyP6XIZs",
    install: { framework: "vite-react", frameworkVersion: "19", agent: "claude-code" },
    optOutCapturingByDefault: optedOut(),
    beforeSend: scrubEvent,
  });

  // A data router (one catch-all route; App keeps its own <Routes>) so the Designer can ask before a coach leaves unsaved work.
  const router = createBrowserRouter([
    {
      path: "*",
      element: (
        <ErrorBoundary scope="app">
          <AuthProvider>
            <App />
          </AuthProvider>
        </ErrorBoundary>
      ),
    },
  ]);
  createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
  );
}

// Installable app: the service worker makes it open fast and work with a weak signal (public/sw.js).
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* the site works the same without it */
    });
  });
}
