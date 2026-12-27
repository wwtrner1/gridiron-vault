import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { starterOpen } from "../lib/plan";
import { addReadyPlaybook, ELEVEN_BOOK_NAME, ELEVEN_BOOK_SIZE, READY_BOOK_NAME, READY_PLAYS } from "../lib/readyPlaybook";
import { FREE_SAMPLE_NUMBERS, STARTERS, STARTERS_IN_ORDER, STARTER_GAMES, starterFormationOnly, starterGame, starterPlay, starterScene } from "../lib/starters";
import type { StarterSpec } from "../lib/starters";
import { useStore } from "../lib/store";
import { useTier } from "../lib/tier";
import { useToast } from "../lib/toast";
import type { Scene, StoredPlay } from "../lib/types";
import { Icon } from "./Icon";
import { PlayThumb } from "./PlayThumb";

type Game = "11" | "5v5";

/** The ready-made playbook that goes with each game: its name, its size and what the row says about it. */
const READY: Record<Game, { name: string; size: number; about?: string }> = {
  // The 11-man playbook is the plays listed under it, so its button says it all and the plays sit higher in the panel.
  "11": { name: ELEVEN_BOOK_NAME, size: ELEVEN_BOOK_SIZE },
  "5v5": { name: READY_BOOK_NAME, size: READY_PLAYS.length, about: "24 flag plays with the reads numbered 1-2-3, as one playbook of your own." },
};

const TYPE_WORDS: Record<StarterSpec["playType"], string> = { pass: "Pass", run: "Run", defense: "Defense", special: "Teaching" };

/**
 * What the coach had picked the last time the section was open. The accordion takes the section off the page
 * when another opens, so the picks are kept here for the visit. A view, not a setting: it is never stored.
 */
const last: { game: Game; query: string; formation: string; openOnly: boolean } = { game: "11", query: "", formation: "all", openOnly: false };

/** A starter's drawing is built once per visit, whole or (for a held-back play) as its formation only. */
const drawn = new Map<string, Scene>();
function drawingOf(spec: StarterSpec, open: boolean): Scene {
  const key = `${spec.n}:${open ? "play" : "set"}`;
  let scene = drawn.get(key);
  if (!scene) {
    scene = open ? starterScene(spec) : starterFormationOnly(spec);
    drawn.set(key, scene);
  }
  return scene;
}

const matches = (s: StarterSpec, q: string) => `${s.name} ${s.formation} ${s.playType} ${s.description} ${s.tags.join(" ")}`.toLowerCase().includes(q);

/**
 * The starter plays inside the Designer (Wes, 2026-12-18: "move playbooks into there where users are able to
 * access them in that location versus having to go out to find plays"). The 11-man offense comes first, the
 * 5-on-5 flag set second. A play opens as a copy of the coach's own, and each game's ready-made playbook is
 * added from here in one press. The same plan rules as the Starter plays screen: a held-back play shows its
 * formation only and can't be opened.
 */
export function PlayLibrary({
  busy = false,
  onOpen,
  onShowBooks,
}: {
  /** The Designer is saving: opening another play waits. */
  busy?: boolean;
  /** Open this copy of a starter (not in the Vault yet). The Designer saves the open play first, then files and opens the copy. */
  onOpen: (copy: StoredPlay) => void;
  /** Switch the section to the coach's own playbooks (after a ready-made playbook is added, or to open it). */
  onShowBooks: () => void;
}) {
  const tier = useTier();
  const toast = useToast();
  const { account } = useAuth();
  const vaultSize = useStore((s) => s.plays.length);
  const playbooks = useStore((s) => s.playbooks);
  const [game, setGame] = useState<Game>(last.game);
  const [query, setQuery] = useState(last.query);
  const [formationPick, setFormationPick] = useState(last.formation);
  const [openPick, setOpenPick] = useState(last.openOnly);
  const [adding, setAdding] = useState(false);

  const allOpen = tier.allStarters;
  const openOnly = openPick && !allOpen;
  const inGame = useMemo(() => STARTERS_IN_ORDER.filter((s) => starterGame(s) === game), [game]);
  const formations = useMemo(() => [...new Set(inGame.map((s) => s.formation))], [inGame]);
  const formation = formations.includes(formationPick) ? formationPick : "all";
  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      // The open plays are spread over both games, so that filter looks at every starter.
      (openOnly ? STARTERS_IN_ORDER : inGame).filter((s) => {
        if (openOnly) return starterOpen(tier, s.n);
        if (formation !== "all" && s.formation !== formation) return false;
        return !q || matches(s, q);
      }),
    [inGame, openOnly, formation, q, tier],
  );

  const pickGame = (id: Game) => {
    last.game = id;
    last.openOnly = false;
    setGame(id);
    setOpenPick(false);
    // The other game has its own formations, so its list starts whole.
    if (id !== game) pickFormation("all");
  };
  const pickQuery = (value: string) => {
    last.query = value;
    setQuery(value);
  };
  const pickFormation = (value: string) => {
    last.formation = value;
    setFormationPick(value);
  };
  const showOpen = (on: boolean) => {
    last.openOnly = on;
    setOpenPick(on);
  };
  const clear = () => {
    pickQuery("");
    pickFormation("all");
    showOpen(false);
  };

  const ready = READY[game];
  const hasReady = playbooks.some((b) => b.name === ready.name);
  async function addReady() {
    if (adding) return;
    setAdding(true);
    try {
      const opts = { tier, vaultSize, ownerName: account?.name ?? "You", signedIn: Boolean(account) };
      const res = game === "11" ? await (await import("../lib/readyEleven")).addElevenPlaybook(opts) : await addReadyPlaybook(opts);
      if (!res.ok) {
        toast(res.reason);
        return;
      }
      toast(`${res.added} plays added to your Vault, filed in the ${ready.name}. Open any one to change it.`);
      onShowBooks();
    } catch {
      toast("That playbook didn't load. Check your signal and try again.");
    } finally {
      setAdding(false);
    }
  }

  const gameWords = STARTER_GAMES.find((g) => g.id === game)?.label ?? "";
  return (
    <div className="plib">
      <div className="seg seg-sm" role="group" aria-label="Starter plays for">
        {STARTER_GAMES.map((g) => (
          <button key={g.id} type="button" className={game === g.id && !openOnly ? "is-on" : ""} aria-pressed={game === g.id && !openOnly} onClick={() => pickGame(g.id)}>
            {g.label}
          </button>
        ))}
      </div>

      {!openOnly && (
        <>
          <label className="pbt-find plib-find">
            <Icon name="search" size={13} />
            <input type="search" value={query} onChange={(e) => pickQuery(e.target.value)} placeholder="Find a starter play" aria-label="Find a starter play" />
          </label>
          <select className="select" aria-label="Formation" value={formation} onChange={(e) => pickFormation(e.target.value)}>
            <option value="all">All {formations.length} formations</option>
            {formations.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>

          <div className="plib-ready" role="group" aria-label={ready.name}>
            <div>
              <b>
                {ready.name} · {ready.size} plays
              </b>
              {hasReady ? <p>It is in your playbooks, ready to open and change.</p> : ready.about ? <p>{ready.about}</p> : null}
            </div>
            {hasReady ? (
              <button type="button" className="dz-btn" onClick={onShowBooks}>
                <Icon name="check" size={13} /> Open it in your playbooks
              </button>
            ) : tier.readyBook ? (
              <button type="button" className="dz-btn is-on" onClick={addReady} disabled={adding}>
                {adding ? "Adding…" : `Add all ${ready.size} to my playbooks`}
              </button>
            ) : (
              <Link to="/pricing" className="dz-btn">
                <Icon name="lock" size={13} /> Comes with Head Coach
              </Link>
            )}
          </div>
        </>
      )}

      {!allOpen && (
        <div className="plib-lock">
          <p className="dz-note">
            <b>{FREE_SAMPLE_NUMBERS.length} starter plays are open on {tier.name}.</b> The other {STARTERS.length - FREE_SAMPLE_NUMBERS.length} come with Head Coach and show their formation only.
          </p>
          <div className="plib-lock-row">
            <button type="button" className={`dz-btn${openOnly ? " is-on" : ""}`} aria-pressed={openOnly} onClick={() => showOpen(!openOnly)}>
              Show the open plays
            </button>
            <Link to="/pricing" className="dz-btn">
              See plans
            </Link>
          </div>
        </div>
      )}

      <p className="dz-note plib-count" role="status">
        {openOnly
          ? `${visible.length} open ${visible.length === 1 ? "play" : "plays"}`
          : visible.length === inGame.length
            ? `${inGame.length} ${gameWords} plays`
            : `${visible.length} of ${inGame.length} ${gameWords} plays`}
      </p>

      {visible.length === 0 ? (
        <div className="plib-none">
          <p className="dz-note">No {gameWords} starter matches that.</p>
          <button type="button" className="dz-btn" onClick={clear}>
            Clear the search
          </button>
        </div>
      ) : (
        <ul className="plib-list" aria-label="Starter plays">
          {visible.map((spec) => {
            const open = starterOpen(tier, spec.n);
            return (
              <li key={spec.n} className={`plib-card${open ? "" : " is-locked"}`}>
                <PlayThumb scene={drawingOf(spec, open)} decorative lazy zoom={{ w: 2.6, h: 1.5 }} />
                <div className="plib-meta">
                  <b>{spec.name}</b>
                  <small>
                    {spec.formation} · {TYPE_WORDS[spec.playType]}
                  </small>
                </div>
                {open ? (
                  <button type="button" className="dz-btn plib-open" onClick={() => onOpen(starterPlay(spec))} disabled={busy} aria-label={`Open a copy of ${spec.name}`}>
                    Open a copy
                  </button>
                ) : (
                  <span className="plib-held">
                    <Icon name="lock" size={12} /> Head Coach · formation only
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
