import { StrictMode, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider, useNavigate } from "react-router-dom";
import { AuthProvider, FIRST_PLAY } from "./lib/auth";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { startAnalytics } from "./lib/heycatch";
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

/**
 * The sign-in provider, with the router's navigate handed in. lib/auth.tsx can't import react-router itself: the API
 * function loads that file, and a router import there takes the whole API down (see the note at the top of auth.tsx).
 */
function Auth({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const onFirstPlay = useCallback(
    () => navigate(FIRST_PLAY.to, { replace: true, state: FIRST_PLAY.state }),
    [navigate],
  );
  return <AuthProvider onFirstPlay={onFirstPlay}>{children}</AuthProvider>;
}

if (!handingOff) {
  // HeyCatch product analytics: its file starts loading now, beside the app, so it is not part of the first
  // download (lib/heycatch.ts has the details and the key).
  void startAnalytics();

  // A data router (one catch-all route; App keeps its own <Routes>) so the Designer can ask before a coach leaves unsaved work.
  const router = createBrowserRouter([
    {
      path: "*",
      element: (
        <ErrorBoundary scope="app">
          <Auth>
            <App />
          </Auth>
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
