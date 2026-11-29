import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { CREATE_ACCOUNT_PATH, OFFERS, TRIAL_DAYS } from "../lib/plan";
import type { NudgeReason } from "../lib/signupNudge";

type Props = {
  reason: NudgeReason;
  /** Plays saved in this browser, for the `plays` heading. */
  plays: number;
  /** Go to the Create account tab (the Designer saves nothing more; the play is already in this browser). */
  onCreate: (path: string) => void;
  onClose: () => void;
};

const HEADS: Record<NudgeReason, (plays: number) => string> = {
  "first-save": () => "Saved in this browser only.",
  plays: (n) => `${n} plays saved in this browser only.`,
  drawing: () => "Want to keep what you're drawing?",
};

/**
 * The Designer's ask for a signed-out coach to make an account (`lib/signupNudge.ts` decides when).
 * A card over the field, never a wall: Not now puts it away and the coach keeps drawing.
 * The founding rate is named only while `GET /api/billing/founding` says spots are left, as on Pricing.
 */
export function SignupNudge({ reason, plays, onCreate, onClose }: Props) {
  const [founding, setFounding] = useState<{ total: number; left: number } | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .foundingSpots()
      .then((f) => alive && setFounding(f))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const rate = OFFERS.find((o) => o.id === "founding");
  const open = Boolean(rate && founding && founding.left > 0);

  return (
    <div className="dz-draftbar dz-nudge" role="region" aria-label="Create a free account" data-testid="signup-nudge">
      <p>
        <b>{HEADS[reason](plays)}</b>
        <span>
          {" "}
          Make a free account to keep your plays on every device you coach from, and get {TRIAL_DAYS} days of Head Coach with every tool on. No card.
        </span>
        {open && founding && rate && (
          <span className="dz-nudge-rate" data-testid="signup-nudge-rate">
            <b>Founding rate:</b> the first {founding.total} coaches on Head Coach pay {rate.price} a month for life. {founding.left} of {founding.total} spots left.
          </span>
        )}
      </p>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => onCreate(CREATE_ACCOUNT_PATH)}>
        Create free account
      </button>
      <button type="button" className="btn btn-quiet btn-sm" onClick={onClose}>
        Not now
      </button>
    </div>
  );
}
