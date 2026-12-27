import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Icon } from "./Icon";
import { Tooltip } from "./Tooltip";
import { useAuth } from "../lib/auth";
import { useTier, useTrialDays } from "../lib/tier";
import { useStore } from "../lib/store";
import { useOwner } from "../lib/owner";
import { NAV_GROUPS, groupOf, type NavItem } from "../lib/nav";
import { PlaybookTree } from "./PlaybookTree";
import { PaymentBanner, SuspendedBanner } from "./PaymentBanner";
import { FocusBoundary } from "./FocusBoundary";
import { PageHelp } from "./Tour";
import { RecentScreens } from "./RecentScreens";

type Props = {
  title: string;
  actions?: React.ReactNode;
  /** A strip under the top bar, e.g. the work tabs. */
  tabs?: React.ReactNode;
  children: React.ReactNode;
};

const ACCOUNT_NAV: NavItem[] = [
  { to: "/pricing", icon: "sparkle", label: "Plans", hint: "Compare plans and see what your plan includes." },
  { to: "/account", icon: "user", label: "Your account", hint: "Your name, plan, exports and data." },
  { to: "/tutorials", icon: "play", label: "Tutorials", hint: "Every screen and every button, with a guided tour of each." },
  { to: "/help", icon: "help", label: "Help & feedback", hint: "Get help, report a problem or tell us what to improve." },
];

const ADMIN_NAV: NavItem = { to: "/admin", icon: "lock", label: "Admin", hint: "Owner console: users, visitors and account recovery." };

export function Shell({ title, actions, tabs, children }: Props) {
  const { account, signOut } = useAuth();
  const tier = useTier();
  const trialDays = useTrialDays();
  const [open, setOpen] = useState(false);
  const rail = useRef<HTMLElement>(null);
  const work = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLElement>(null);
  // The top bar wraps on a phone, so the Recent screens bar (sticky under it) reads its height.
  useLayoutEffect(() => {
    const bar = top.current;
    const box = work.current;
    if (!bar || !box || typeof ResizeObserver === "undefined") return;
    const set = () => box.style.setProperty("--topbar-h", `${bar.offsetHeight}px`);
    set();
    const watch = new ResizeObserver(set);
    watch.observe(bar);
    return () => watch.disconnect();
  }, []);
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 900px)");
    const update = () => { setNarrow(query.matches); setOpen(false); };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const plays = useStore((s) => s.plays);
  const owner = useOwner();
  // The side menu's groups (Wes, 2026-11-21): one open at a time. Each screen starts with only
  // the group holding it open; opening another closes it.
  const { pathname } = useLocation();
  const here = groupOf(pathname);
  const [picked, setPicked] = useState<{ at: string; id: string | null } | null>(null);
  const openId = picked && picked.at === pathname ? picked.id : (here ?? null);
  const openGroups = openId ? [openId] : [];
  const toggleGroup = (id: string) => setPicked({ at: pathname, id: openId === id ? null : id });

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <aside ref={rail} className={`rail${open ? " is-open" : ""}`} id="rail-nav" aria-label="Playbook navigation" inert={narrow && !open} tabIndex={-1}>
        {narrow && open && <FocusBoundary panel={rail} onClose={() => setOpen(false)} />}
        <button type="button" className="btn btn-quiet only-narrow" onClick={() => setOpen(false)} aria-label="Close navigation">
          <Icon name="close" size={18} />
        </button>
        <Link to="/" className="rail-brand">
          <Mark />
          <span>
            <b>GridIronVault</b>
            <small>PLAYBOOK STUDIO</small>
          </span>
        </Link>

        <div className="rail-group">
          <Link
            to="/build"
            className="rail-link"
            style={{
              background: "var(--cyan)",
              color: "#04212A",
              fontWeight: 700,
            }}
          >
            <Icon name="plus" size={16} />
            Draft a play
          </Link>
        </div>

        <nav className="rail-group" aria-labelledby="rail-playbook">
          <p id="rail-playbook">Playbook</p>
          {NAV_GROUPS.map((g) => {
            const shown = openGroups.includes(g.id);
            return (
              <div key={g.id} className={`rail-sec${shown ? " is-open" : ""}`}>
                <button
                  type="button"
                  className="rail-sec-head"
                  aria-expanded={shown}
                  aria-controls={`rail-sec-${g.id}`}
                  onClick={() => toggleGroup(g.id)}
                >
                  <span>{g.label}</span>
                  {!shown && <small aria-hidden="true">{g.items.length}</small>}
                  <Icon name="chevron" size={14} />
                </button>
                {shown && (
                  <div id={`rail-sec-${g.id}`} className="rail-sec-body">
                    {g.items.map((item) => (
                      <RailLink key={item.to} item={item} onNavigate={() => setOpen(false)}>
                        {item.to === "/vault" && plays.length > 0 && <b>{plays.length}</b>}
                      </RailLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="rail-group rail-tree">
          <PlaybookTree idPrefix="rail-tree" onNavigate={() => setOpen(false)} />
        </div>

        <nav className="rail-group" aria-labelledby="rail-account">
          <p id="rail-account">Account</p>
          {(owner ? [...ACCOUNT_NAV, ADMIN_NAV] : ACCOUNT_NAV).map((item) => (
            <RailLink key={item.to} item={item} onNavigate={() => setOpen(false)} />
          ))}
        </nav>

        <div className="rail-foot">
          {tier.id === "free" && (
            <div className="rail-plan">
              <p>
                You are on Sideline — {plays.length} of {tier.playLimit} plays used.
              </p>
              <Link to="/pricing" className="btn btn-primary btn-sm btn-block">
                Unlock the full kit
              </Link>
            </div>
          )}
          {tier.id === "trial" && trialDays !== null && (
            <div className="rail-plan">
              <span className="pill pill-cyan">Trial</span>
              <p style={{ marginTop: 8 }}>
                {trialDays === 0 ? "Your Head Coach trial ends today." : `${trialDays} day${trialDays === 1 ? "" : "s"} left of Head Coach.`} Your plays stay after it ends.
              </p>
              <Link to="/pricing" className="btn btn-primary btn-sm btn-block">
                Keep Head Coach
              </Link>
            </div>
          )}
          <div className="rail-user">
            <span className="avatar" aria-hidden="true">
              {(account?.name ?? "C").slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{account?.name ?? "Guest coach"}</strong>
              <small>{account ? tier.name : "Saved in this browser"}</small>
            </div>
            {account ? (
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => signOut()}
                title="Sign out"
                aria-label={`Sign out of ${account.name ?? "your account"}`}
              >
                <Icon name="close" size={15} />
              </button>
            ) : (
              <Link to="/signin" className="btn btn-quiet btn-sm">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </aside>

      <div className="work" ref={work}>
        <header className="topbar" ref={top}>
          <button
            type="button"
            className="btn btn-ghost btn-sm only-narrow"
            onClick={() => setOpen((v) => !v)}
            aria-label="Playbook navigation"
            aria-expanded={open}
            aria-controls="rail-nav"
          >
            <Icon name="multiselect" size={16} />
          </button>
          <h1>{title}</h1>
          <div className="spacer" />
          {actions}
          <PageHelp />
        </header>
        <SuspendedBanner />
        <PaymentBanner />
        {tabs}
        <RecentScreens />
        <main id="main" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}

function RailLink({ item, onNavigate, children }: { item: NavItem; onNavigate: () => void; children?: React.ReactNode }) {
  return (
    <Tooltip title={item.label} hint={item.hint}>
      <NavLink
        to={item.to}
        className={({ isActive }) => `rail-link${isActive ? " is-active" : ""}`}
        onClick={onNavigate}
      >
        <Icon name={item.icon} size={16} />
        {item.label}
        {children}
      </NavLink>
    </Tooltip>
  );
}

/** The GridIronVault app icon: the G wrapped around a football. Decorative; the name is always beside it. */
export function Mark({ size = 30 }: { size?: number }) {
  return <img className="brand-mark" src="/brand/mark-80.png" width={size} height={size} alt="" aria-hidden="true" />;
}
