import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import { useAuth } from "./auth";
import { cleanBrand, colorsFromPixels, DEFAULT_BRAND, LOGO_MAX_CHARS, LOGO_PX, type TeamBrand } from "./brandData";

export * from "./brandData";

/**
 * Team branding: the coach's team name, logo and two colors. Kept in this
 * browser and copied to the account while signed in (`BrandSync`, newer
 * wins), so every device draws the same field. The field draws the logo at
 * midfield and the colors in the end zones, and wristbands and PDFs carry the
 * name, logo and colors. The logo is a small PNG data URL (the CSP allows
 * data: images).
 */
const KEY = "grid1ronvault.brand.v1";
/**
 * The account whose brand this browser holds. A logo belongs to the coach who
 * chose it: another account signing in here starts from its own brand (never
 * this one, and this one is never sent to it), and signing out puts the plain
 * GridIronVault look back.
 */
const OWNER_KEY = "grid1ronvault.brand.owner.v1";

function ownerOf(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

function setOwner(id: string | null) {
  try {
    if (id) localStorage.setItem(OWNER_KEY, id);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    /* the brand still follows the account; only the hand-over check is lost */
  }
}

function read(): TeamBrand {
  try {
    return cleanBrand(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return DEFAULT_BRAND;
  }
}

let state = read();
const listeners = new Set<(from: "local" | "account") => void>();

function write(next: TeamBrand, from: "local" | "account") {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    if (from === "local" && next.logo && next.logo !== state.logo) throw new Error("This browser is out of room for the logo. Try a smaller image.");
  }
  state = next;
  listeners.forEach((l) => l(from));
}

export const brandStore = {
  get: () => state,
  subscribe(l: (from: "local" | "account") => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  /** A change made here: stamped now, and the account copy follows a moment later. Throws a coach-facing message when storage is full. */
  set(patch: Partial<TeamBrand>) {
    write(cleanBrand({ ...state, ...patch, updatedAt: new Date().toISOString() }), "local");
  },
  clear() {
    brandStore.set({ ...DEFAULT_BRAND });
  },
};

export const useBrand = () => useSyncExternalStore(brandStore.subscribe, brandStore.get, brandStore.get);

/** True once the coach has set anything worth showing. */
export const hasBrand = (b: TeamBrand) => !!(b.logo || b.name.trim() || b.primary !== DEFAULT_BRAND.primary || b.secondary !== DEFAULT_BRAND.secondary);

/** What the account holds, so an unchanged brand isn't sent again. */
let sentAt = "";
const PUSH_DELAY_MS = 1500;
/** How long to wait before asking the account again after a read that got no answer. */
const PULL_RETRY_MS = [3000, 10000, 30000, 60000];

/**
 * True once this sign-in has read the account's brand. A change that isn't about the brand itself (the Field controls
 * ride on it) is held back until then, so a browser that couldn't reach the account never sends a plain brand over the
 * account's logo and colors.
 */
let pulled = false;
const pulledListeners = new Set<() => void>();

/** True once this sign-in has read the account's brand (and false when signed out or before the first read). */
export const isBrandPulled = () => pulled;

/** Called each time this sign-in has read the account's brand (whether or not the account had one), so anything riding on the brand can settle. */
export function onBrandPulled(listener: () => void) {
  pulledListeners.add(listener);
  return () => void pulledListeners.delete(listener);
}

async function pushBrand() {
  const b = brandStore.get();
  // A browser that has never been branded has nothing to send (and must not blank the account's).
  if (!b.updatedAt || b.updatedAt === sentAt) return;
  if (!pulled && !hasBrand(b)) return;
  try {
    const res = await api.saveBrand(b);
    if (res.withheld) {
      // The owner's own logo can't ride on another account: back to the plain look (the Field controls stay).
      write({ ...DEFAULT_BRAND, ...(b.field ? { field: b.field } : {}) }, "account");
      sentAt = "";
      return;
    }
    sentAt = res.brand?.updatedAt ?? b.updatedAt;
  } catch {
    /* still saved in this browser; the next change tries again */
  }
}

/**
 * Mounted once, under the sign-in provider, like MyTeamSync. Signing in pulls
 * the account's brand and keeps whichever is newer; every change here pushes
 * a moment later.
 */
export function BrandSync() {
  const { account, status } = useAuth();
  const id = account?.id;

  useEffect(() => {
    if (status !== "ready") return;
    const owner = ownerOf();
    pulled = false;
    if (!id) {
      // Signed out: an account's logo and colors don't stay on the screen for whoever uses this browser next.
      if (owner) {
        write({ ...DEFAULT_BRAND }, "account");
        sentAt = "";
        setOwner(null);
      }
      return;
    }
    if (owner && owner !== id) {
      // Another coach's brand is in this browser: start from the plain look, so it is never shown here or sent up.
      write({ ...DEFAULT_BRAND }, "account");
      sentAt = "";
    }
    // A brand made signed out in this browser is this coach's own work, so it goes to this account, unless the
    // account already has a brand of its own: a browser that never recorded whose brand it holds can't vouch for it.
    const unowned = !owner;
    // "Unowned" speaks for the brand as it stood when this sign-in began; a change made here since is the coach's own.
    const startStamp = brandStore.get().updatedAt;
    setOwner(id);
    let alive = true;
    let timer: number | undefined;
    let retry: number | undefined;
    let tries = 0;
    let pulling = false;
    const off = brandStore.subscribe((from) => {
      if (from !== "local" || !alive) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void pushBrand(), PUSH_DELAY_MS);
    });
    // Pull first, so a fresh browser never sends the default look over the account's.
    const pull = () => {
      if (pulling) return;
      pulling = true;
      window.clearTimeout(retry);
      void api
        .brand()
        .then(({ brand: raw }) => {
          if (!alive) return;
          if (raw) {
            const remote = cleanBrand(raw);
            const local = brandStore.get();
            const vouched = unowned && local.updatedAt === startStamp;
            if (remote.updatedAt > local.updatedAt || (vouched && hasBrand(remote))) {
              write(remote, "account");
              sentAt = remote.updatedAt;
            } else if (remote.updatedAt === local.updatedAt) sentAt = local.updatedAt;
          }
          tries = 0;
          pulled = true;
          pulledListeners.forEach((l) => l());
        })
        .catch(() => {
          // No answer: the brand in this browser still works. Ask again a little later (a lost signal asks again by
          // itself when it returns), because settings riding on the brand wait for this read.
          if (alive && tries < PULL_RETRY_MS.length && navigator.onLine !== false) retry = window.setTimeout(pull, PULL_RETRY_MS[tries++]);
        })
        .finally(() => {
          pulling = false;
          if (alive) void pushBrand();
        });
    };
    pull();
    // A change made with no signal goes up when the signal is back (a no-op when the account is current); a pull
    // that never got through is made again first.
    const online = () => {
      if (pulled) void pushBrand();
      else {
        tries = 0;
        pull();
      }
    };
    window.addEventListener("online", online);
    return () => {
      alive = false;
      pulled = false;
      window.clearTimeout(timer);
      window.clearTimeout(retry);
      window.removeEventListener("online", online);
      off();
    };
  }, [id, status]);

  return null;
}

/**
 * Reads an image file into a logo: scaled to at most LOGO_PX, kept as PNG so a
 * see-through background stays see-through, plus the colors pulled from it.
 */
/** A logo the coach picked can't be used, said in coach words (anything else that throws is a decode error). */
export class LogoError extends Error {}

export async function logoFromFile(file: File): Promise<{ logo: string; primary: string; secondary: string } | null> {
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) throw new LogoError("Choose a PNG, JPG, WebP, GIF or SVG image of your logo.");
  if (file.size > 8 * 1024 * 1024) throw new LogoError("That image is over 8 MB. Choose a smaller copy of your logo.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That image didn't open. Try saving it as a PNG first."));
      i.src = url;
    });
    const w0 = img.naturalWidth || LOGO_PX;
    const h0 = img.naturalHeight || LOGO_PX;
    const k = Math.min(1, LOGO_PX / Math.max(w0, h0));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * k));
    canvas.height = Math.max(1, Math.round(h0 * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const logo = canvas.toDataURL("image/png");
    if (logo.length > LOGO_MAX_CHARS) throw new LogoError("That logo is too detailed to keep. Try a simpler or smaller image.");
    const colors = colorsFromPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data) ?? { primary: DEFAULT_BRAND.primary, secondary: DEFAULT_BRAND.secondary };
    return { logo, ...colors };
  } finally {
    URL.revokeObjectURL(url);
  }
}
