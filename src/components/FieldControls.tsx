import { useRef } from "react";
import { useAuth } from "../lib/auth";
import { useDialogFocus } from "../lib/dialogFocus";
import { CONTRASTS, GRID_SIZES, HASHES, SNAP_RADII, fieldPrefsStore, useFieldPrefs } from "../lib/fieldPrefs";
import { clampRule, RULE_LIMITS, RULE_PRESETS, type RuleLines } from "../lib/rules";
import { Icon } from "./Icon";

type Props = {
  rules: RuleLines;
  onRules: (next: RuleLines) => void;
  /** Snap lines to players (the drawing bar's Snap, S). */
  snapPlayers: boolean;
  onSnapPlayers: () => void;
  onClose: () => void;
};

/** One row of choices: a label and chips, one of them on. */
function Choice<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: { value: T; label: string; hint?: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="fc-row" role="radiogroup" aria-label={label}>
      <span className="fc-label">{label}</span>
      <div className="chip-row">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            className={`chip${o.value === value ? " is-on" : ""}`}
            title={o.hint}
            onClick={() => onPick(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Field Controls: every setting for how the field looks and how drawing snaps,
 * in one panel above the field. Kept on the coach's account while signed in (and in
 * this browser always); the field markings and rule lines print the same way they
 * show here.
 */
export function FieldControls({ rules, onRules, snapPlayers, onSnapPlayers, onClose }: Props) {
  const prefs = useFieldPrefs();
  const { account } = useAuth();
  const panel = useRef<HTMLDivElement>(null);

  // Focus moves in once (never again while a box is being typed in), Tab stays inside, Escape closes, focus goes back to Extras.
  useDialogFocus(panel, onClose);

  return (
    <>
      <div className="stage-menu-scrim" onPointerDown={onClose} aria-hidden="true" />
      <div className="fc-panel" id="field-controls" role="dialog" aria-modal="true" aria-labelledby="fc-title" ref={panel} tabIndex={-1}>
        <div className="fc-head">
          <h2 id="fc-title">Field controls</h2>
          <button type="button" className="fc-close" onClick={onClose} aria-label="Close field controls">
            <Icon name="close" size={14} />
          </button>
        </div>

        <p className="fc-section">Drawing</p>
        <Choice label="Snap to grid" value={prefs.grid} options={GRID_SIZES} onPick={(grid) => fieldPrefsStore.set({ grid })} />
        <label className="switch fc-switch">
          <input type="checkbox" checked={snapPlayers} onChange={onSnapPlayers} />
          Snap lines to players
        </label>
        {snapPlayers && (
          <Choice label="Snap radius" value={prefs.snapRadius} options={SNAP_RADII} onPick={(snapRadius) => fieldPrefsStore.set({ snapRadius })} />
        )}

        <p className="fc-section">Field markings</p>
        <Choice
          label="Hash marks"
          value={prefs.hashes}
          options={HASHES.map((h) => ({ value: h.id, label: h.label, hint: h.hint }))}
          onPick={(hashes) => fieldPrefsStore.set({ hashes })}
        />
        <Choice
          label="Yard lines"
          value={prefs.contrast}
          options={CONTRASTS.map((c) => ({ value: c.id, label: c.label, hint: c.hint }))}
          onPick={(contrast) => fieldPrefsStore.set({ contrast })}
        />
        <label className="switch fc-switch">
          <input type="checkbox" checked={prefs.losLabel} onChange={(e) => fieldPrefsStore.set({ losLabel: e.target.checked })} />
          Show the LOS tag beside the field
        </label>

        <p className="fc-section">Flag overlays</p>
        <label className="switch fc-switch">
          <input type="checkbox" checked={rules.on} onChange={(e) => onRules({ ...rules, on: e.target.checked })} />
          Show the rush line and no-run zone
        </label>
        <div className="chip-row fc-presets">
          {RULE_PRESETS.map((r) => (
            <button
              key={r.id}
              type="button"
              title={r.note}
              className={`chip${rules.set === r.id ? " is-on" : ""}`}
              onClick={() => onRules({ on: true, rush: r.rush, noRun: r.noRun, set: r.id })}
            >
              {r.name}
            </button>
          ))}
        </div>
        <div className="fc-nums">
          <label>
            <span>Rush line (yds)</span>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={RULE_LIMITS.rush.min}
              max={RULE_LIMITS.rush.max}
              value={rules.rush}
              onChange={(e) => onRules({ ...rules, rush: clampRule(Number(e.target.value), "rush") })}
            />
          </label>
          <label>
            <span>No-run zone (yds)</span>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={RULE_LIMITS.noRun.min}
              max={RULE_LIMITS.noRun.max}
              value={rules.noRun}
              onChange={(e) => onRules({ ...rules, noRun: clampRule(Number(e.target.value), "noRun") })}
            />
          </label>
        </div>
        <p className="hint">
          Leagues differ, so set your own distances. The no-run zone shows on the Red zone and Flag 30×70 views, counted back from the goal line.
        </p>
        <p className="fc-foot">
          {account ? "Saved to your account, so every device draws the same way." : "Saved in this browser. Sign in and they follow you to every device."} Hash marks and yard lines print the way you see
          them, and Export starts with the rule lines on while they show here. The grid never prints.
        </p>
      </div>
    </>
  );
}
