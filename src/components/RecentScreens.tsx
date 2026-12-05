import { Link, useLocation } from "react-router-dom";
import { SCREEN_NAMES, forgetScreen, screenKey, useRecentScreens, wantMemory } from "../lib/screenMemory";
import "../styles/recent.css";

/**
 * The screens a coach has been on this visit, as tabs under the page's top bar. A chip takes
 * them back to the address it was left on, scrolled where it was left, with its searches and
 * filters still typed in (`lib/screenMemory.ts`). Hidden until there are two screens to go
 * between, and on paper.
 */
export function RecentScreens() {
  const screens = useRecentScreens();
  const { pathname } = useLocation();
  const here = screenKey(pathname);
  if (screens.length < 2) return null;
  return (
    <nav className="rs" aria-label="Recent screens">
      <span className="rs-label" aria-hidden="true">
        Recent
      </span>
      <ul>
        {screens.map((s) => {
          const name = SCREEN_NAMES[s.key];
          return (
            <li key={s.key} className={s.key === here ? "is-here" : undefined}>
              {s.key === here ? (
                <span className="rs-chip" aria-current="page">
                  {name}
                </span>
              ) : (
                <>
                  <Link className="rs-chip" to={s.path} onClick={() => wantMemory(s.key)} aria-label={`Back to ${name}, where you left it`}>
                    {name}
                  </Link>
                  <button type="button" className="rs-x" onClick={() => forgetScreen(s.key)} aria-label={`Forget ${name}`}>
                    <span aria-hidden="true">×</span>
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
