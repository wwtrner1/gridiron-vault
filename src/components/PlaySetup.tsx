import { useMemo, useState } from "react";
import { Modal } from "./Modal";
import { PlayThumb } from "./PlayThumb";
import { personnelGroups } from "../lib/personnel";
import { formationsFor, isElevenOnly, naturalPersonnel } from "../lib/formations";
import { FIELD_VIEWS } from "../lib/field";
import { TRIAL_DAYS } from "../lib/plan";
import { defaultFormation, defaultView, NEW_BOOK, planFor, setSetupWanted, setupPlayers, setupScene, setupWanted, type SetupChoice } from "../lib/playSetup";
import type { TokenPreset } from "../lib/presets";
import type { FieldView } from "../lib/types";

type Props = {
  initial: SetupChoice;
  books: { id: string; name: string }[];
  tokens: TokenPreset[];
  onStart: (choice: SetupChoice) => void;
  /** Close without setting anything up: a blank field. */
  onSkip: () => void;
  /** A coach who just made their account: say the trial is on and that this is their first play. */
  welcome?: boolean;
};

/**
 * New Play setup: name, personnel, formation, field and playbook, then the
 * field opens with that personnel already lined up. Everything starts on the
 * coach's last picks, so a repeat play is a name and Enter.
 */
export function PlaySetup({ initial, books, tokens, onStart, onSkip, welcome = false }: Props) {
  const [c, setC] = useState(initial);
  const [skipNext, setSkipNext] = useState(() => !setupWanted());
  const set = (patch: Partial<SetupChoice>) => setC((now) => ({ ...now, ...patch }));
  const plan = planFor(c.personnel);
  const placed = useMemo(() => setupPlayers(c.personnel, c.formation), [c.personnel, c.formation]);
  // The field as it will open, so the coach sees which end the offense and the defense line up at before opening it.
  const preview = useMemo(() => setupScene({ ...c, name: "" }, tokens).scene, [c.personnel, c.formation, c.view, c.pov, tokens]);

  const pickPersonnel = (personnel: string) =>
    set({
      personnel,
      formation: defaultFormation(personnel),
      view: defaultView(personnel, c.view),
      // A defensive group is usually drawn from the defense's end; the coach can still pick the other.
      pov: planFor(personnel).side === "defense" ? "defense" : "offense",
    });

  // 8-man and 6-man trim the 11-man set, so they keep to the sets every game has.
  const formations = plan.side === "offense" ? formationsFor(plan.game).filter((n) => !plan.keep || !isElevenOnly(n)) : [];
  const elevenSets = formations.filter(isElevenOnly);
  const stockSets = formations.filter((n) => !isElevenOnly(n));
  /** An 11-man set brings the personnel it is drawn for (Dallas Pro is 21); the coach can change it back after. */
  const pickFormation = (formation: string) => {
    const code = plan.side === "offense" && plan.game === "11" && !plan.keep ? naturalPersonnel(formation) : null;
    set(code ? { formation, personnel: `${code} personnel` } : { formation });
  };

  const finish = (start: boolean) => {
    setSetupWanted(!skipNext);
    if (start) onStart(c.book === NEW_BOOK && !c.newBook.trim() ? { ...c, book: "" } : c);
    else onSkip();
  };

  return (
    <Modal
      title="New play"
      onClose={() => finish(false)}
      footer={
        <>
          <button type="button" className="btn btn-quiet" onClick={() => finish(false)}>
            Blank field
          </button>
          <button type="submit" form="play-setup" className="btn btn-primary">
            Open the field
          </button>
        </>
      }
    >
      <form
        id="play-setup"
        className="ps"
        onSubmit={(e) => {
          e.preventDefault();
          finish(true);
        }}
        onKeyDown={(e) => {
          // Enter from any box or list opens the field, so a repeat setup is one keystroke.
          const el = e.target as HTMLElement;
          if (e.key === "Enter" && el.tagName === "SELECT") {
            e.preventDefault();
            finish(true);
          }
        }}
      >
        {welcome && (
          <p className="ps-welcome" role="status">
            <b>Welcome, Coach. Your {TRIAL_DAYS}-day Head Coach trial is on, no card.</b> Start with your first play: name it, pick
            your players and a formation, then open the field and draw the routes.
          </p>
        )}
        <label className="field">
          <span>Play name</span>
          <input
            className="input"
            value={c.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Trips Right Smash"
            autoFocus
            aria-describedby="ps-name-hint"
          />
        </label>
        <small className="hint field-hint" id="ps-name-hint">Optional now. You name it for good when you save.</small>

        <div className="ps-row">
          <label className="field">
            <span>Personnel</span>
            <select className="select" value={c.personnel} onChange={(e) => pickPersonnel(e.target.value)}>
              {personnelGroups("pass").map((g) => (
                <optgroup key={g.id} label={g.label}>
                  {g.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {plan.side === "offense" && (
            <label className="field">
              <span>Formation</span>
              <select className="select" value={c.formation} onChange={(e) => pickFormation(e.target.value)}>
                {elevenSets.length > 0 ? (
                  <>
                    <optgroup label="11-man sets">
                      {elevenSets.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Any game">
                      {stockSets.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </optgroup>
                  </>
                ) : (
                  stockSets.map((n) => <option key={n}>{n}</option>)
                )}
              </select>
            </label>
          )}
        </div>

        {preview.nodes.length > 0 && (
          <div className="ps-thumb">
            <PlayThumb
              scene={preview}
              label={plan.side === "defense" ? `${plan.name} against a scout offense, drawn from ${c.pov === "defense" ? "the defense's" : "the offense's"} end` : `${c.formation}, ${c.personnel}`}
            />
          </div>
        )}
        <p className="hint ps-note">
          {plan.side === "offense"
            ? `${placed.length} players line up in ${c.formation}. Move any of them once the field opens.`
            : plan.side === "defense"
              ? plan.exact
                ? `Your ${c.personnel} (${plan.name}) lines up against a scout offense.`
                : `The closest set we draw (${plan.name}) lines up against a scout offense. Adjust it to match.`
              : "Opens an empty field. Drop your unit from the player trays."}
        </p>

        <div className="ps-row">
          <div className="field">
            <span id="ps-pov">Draw it from</span>
            <div className="seg" role="group" aria-labelledby="ps-pov">
              {(["offense", "defense"] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  className={c.pov === side ? "is-on" : ""}
                  aria-pressed={c.pov === side}
                  onClick={() => set({ pov: side })}
                >
                  The {side}'s end
                </button>
              ))}
            </div>
            <small className="hint field-hint">
              {c.pov === "defense"
                ? "The offense reads from the top of the card and the defense lines up at the bottom."
                : "The offense lines up at the bottom of the card and attacks up the field."}
            </small>
          </div>
        </div>

        <div className="ps-row">
          <label className="field">
            <span>Field</span>
            <select className="select" value={c.view} onChange={(e) => set({ view: e.target.value as FieldView })}>
              {FIELD_VIEWS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Playbook</span>
            <select className="select" value={c.book} onChange={(e) => set({ book: e.target.value })}>
              <option value="">Just the Vault</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
              <option value={NEW_BOOK}>New playbook…</option>
            </select>
          </label>
        </div>
        {c.book === NEW_BOOK && (
          <label className="field">
            <span>New playbook name</span>
            <input className="input" value={c.newBook} onChange={(e) => set({ newBook: e.target.value })} placeholder="Varsity Offense 2026" />
          </label>
        )}
        {c.book && <p className="hint ps-note">The play goes in this playbook the first time you save it.</p>}

        <label className="switch ps-skip">
          <input type="checkbox" checked={skipNext} onChange={(e) => setSkipNext(e.target.checked)} />
          <span>Skip this next time and open a blank field (turn it back on from the Edit menu in the Designer)</span>
        </label>
      </form>
    </Modal>
  );
}
