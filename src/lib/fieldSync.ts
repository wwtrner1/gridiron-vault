import { brandStore, isBrandPulled, onBrandPulled } from "./brand";
import { fieldPrefsStore } from "./fieldPrefs";
import { DEFAULT_FIELD_SETTINGS, cleanFieldSettings, sameFieldSettings, type FieldSettings } from "./fieldPrefsData";
import { DEFAULT_RULES, loadRules, onRulesChange, saveRules, type RuleLines } from "./rules";

/**
 * Field controls on the account (Wes 2026-11-13: settings belong to the account and follow the coach to every device).
 *
 * The settings stay where they were, in this browser (fieldPrefs.ts, rules.ts), so the field draws at once and with no
 * signal. This file only carries them to and from the team brand's `field` key (brandData.ts), which BrandSync already
 * copies to the account while signed in, newer copy winning:
 *  - a change made here is written to the brand (BrandSync sends it a moment later), but only once BrandSync has really
 *    read the account this visit. Writing the brand stamps all of it newer, so before that read (signed out, no signal,
 *    a slow answer) the change would let this browser's copy of the brand beat the account's and send over its logo,
 *    colors and other settings. Until then the change waits in this browser's own keys;
 *  - when the read finishes, a brand that came from the account with Field controls in it is laid over this browser's
 *    settings, unless this browser had already been carrying the account's (it had a `field` in its brand) and was
 *    changed since: that change is the coach's newer word and goes up on top of the account's brand instead;
 *  - an account that has none yet takes this browser's settings the first time they differ from the defaults;
 *  - when BrandSync puts the plain look back (signing out, or another coach signing in on this browser), the settings
 *    go back to the defaults too, so they are never shown to or sent for someone else.
 *
 * Browser-only code: import it for its effect from the app, never from a file the API function loads.
 */

let applying = false;
let rules: RuleLines = loadRules();
/** The Field controls the brand held when it last changed: what this browser has been carrying for the account. */
let known: FieldSettings | undefined = cleanFieldSettings(brandStore.get().field);

// The rules ride in memory (as well as in storage) so a refused write can't make the two halves disagree.
const current = (): FieldSettings => ({ ...fieldPrefsStore.get(), rules });

/** Lay settings over this browser's without sending them back up. */
function apply(settings: FieldSettings) {
  applying = true;
  try {
    fieldPrefsStore.set(settings);
    saveRules(settings.rules);
  } finally {
    applying = false;
  }
}

function send() {
  if (applying || !isBrandPulled()) return;
  // A setting pressed again at the value it already has changes nothing on the account.
  if (sameFieldSettings(known ?? DEFAULT_FIELD_SETTINGS, current())) return;
  brandStore.set({ field: current() });
}

fieldPrefsStore.subscribe(send);
onRulesChange((next) => {
  rules = next;
  send();
});

brandStore.subscribe((from) => {
  const brand = brandStore.get();
  const before = known;
  known = cleanFieldSettings(brand.field);
  if (from !== "account") return;
  if (known) {
    // A change made here while the account hadn't been read is newer than what the brand carried: it is kept (and sent
    // when the read finishes) instead of being replaced.
    const pending = before && !sameFieldSettings(before, current());
    if (!pending && !sameFieldSettings(known, current())) apply(known);
  } else if (!brand.updatedAt && !sameFieldSettings(DEFAULT_FIELD_SETTINGS, current())) {
    // The plain look came back (signed out, or another coach's browser): the settings go with it.
    apply({ ...DEFAULT_FIELD_SETTINGS, rules: DEFAULT_RULES });
  }
});

onBrandPulled(() => {
  // Whatever differs now is a change of this browser's that the account hasn't heard (a pending edit, or the first
  // Field controls an account without any is about to take): it goes up.
  send();
});
