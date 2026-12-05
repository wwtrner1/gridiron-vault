/**
 * Auto Mask: find the grass in one frame of a coach's own film so a drawing can run UNDER the
 * players (an arrow on the turf that a defender stands over) instead of across their bodies.
 * Our own method, plain color math, nothing taken from another product: the grass is the
 * dominant saturated green hue; a pixel counts as grass when its hue is near that hue and it is
 * colored enough to not be a white jersey, a gray pants, a black helmet or a shadow so dark its
 * hue is noise. Thin white lines and hash marks are closed over (they are lines on the field, not
 * players), so a drawing is not cut by every yard line.
 *
 * Pure: works on `{ data, width, height }` (what a canvas `getImageData` gives) so server tests
 * can run it with no browser. Sport-neutral: copy this file to another Vault as is.
 */

export type Pixels = { data: Uint8ClampedArray | Uint8Array | number[]; width: number; height: number };

/** The grass: hue in degrees (0 to 360), saturation and value from 0 to 1. */
export type Grass = { h: number; s: number; v: number };

export const MASK = {
  /** The widest picture the mask is worked out on; the result is stretched back over the frame. */
  workWidth: 640,
  /** Looseness, 0 (only the exact grass color) to 100 (every green, and the shade of it). */
  looseness: { min: 0, max: 100, start: 50 },
  /** A frame needs this much grass before Auto Mask offers to run. */
  minShare: 0.06,
};

export type Mask = { mask: Uint8ClampedArray; width: number; height: number; /** Fraction of the picture that is grass. */ share: number };

/** r, g, b (0 to 255) to hue (degrees), saturation, value. */
export function toHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max / 255 };
}

/** The shortest way round the hue wheel between two hues, in degrees. */
export const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** How far a frame has to be saturated and bright before its hue means anything. */
const COLORED = { s: 0.2, v: 0.15 };

/** The picture shrunk to the working width (nearest pixel, the cheap way, since only colors are read). */
export function shrink(img: Pixels, width = MASK.workWidth): Pixels {
  if (img.width <= width) return img;
  const w = width;
  const h = Math.max(1, Math.round((img.height * w) / img.width));
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.floor(((y + 0.5) * img.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(((x + 0.5) * img.width) / w));
      const from = (sy * img.width + sx) * 4;
      const to = (y * w + x) * 4;
      data[to] = img.data[from];
      data[to + 1] = img.data[from + 1];
      data[to + 2] = img.data[from + 2];
      data[to + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

/**
 * The grass in a frame: the strongest green hue among the colored pixels, averaged. Null when no
 * green covers `MASK.minShare` of the picture (a night shot, snow, a blue turf: the coach taps the
 * grass instead, `grassAt`).
 */
export function findGrass(img: Pixels): Grass | null {
  const { data, width, height } = shrink(img);
  const count = width * height;
  if (!count) return null;
  // Greens only (yellow-green to blue-green), in 5 degree steps.
  const FROM = 50;
  const TO = 175;
  const bins = new Array<number>(Math.ceil((TO - FROM) / 5) + 1).fill(0);
  for (let i = 0; i < count; i++) {
    const { h, s, v } = toHsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (s < COLORED.s || v < COLORED.v || h < FROM || h > TO) continue;
    bins[Math.round((h - FROM) / 5)]++;
  }
  // The window of three bins with the most pixels is the grass.
  let best = -1;
  let at = 0;
  for (let b = 0; b < bins.length; b++) {
    const sum = (bins[b - 1] ?? 0) + bins[b] + (bins[b + 1] ?? 0);
    if (sum > best) {
      best = sum;
      at = b;
    }
  }
  if (best / count < MASK.minShare) return null;
  const peak = FROM + at * 5;
  let n = 0;
  let sx = 0;
  let sy = 0;
  let ss = 0;
  let sv = 0;
  for (let i = 0; i < count; i++) {
    const { h, s, v } = toHsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (s < COLORED.s || v < COLORED.v || hueGap(h, peak) > 15) continue;
    n++;
    sx += Math.cos((h * Math.PI) / 180);
    sy += Math.sin((h * Math.PI) / 180);
    ss += s;
    sv += v;
  }
  if (!n) return null;
  let h = (Math.atan2(sy / n, sx / n) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { h, s: ss / n, v: sv / n };
}

/** The grass where the coach tapped: the average color of a small patch (x and y are 0 to 1 across the picture). */
export function grassAt(img: Pixels, x: number, y: number, radius = 3): Grass | null {
  const { data, width, height } = shrink(img);
  const cx = Math.round(Math.min(1, Math.max(0, x)) * (width - 1));
  const cy = Math.round(Math.min(1, Math.max(0, y)) * (height - 1));
  let n = 0;
  let sx = 0;
  let sy = 0;
  let ss = 0;
  let sv = 0;
  for (let j = Math.max(0, cy - radius); j <= Math.min(height - 1, cy + radius); j++) {
    for (let i = Math.max(0, cx - radius); i <= Math.min(width - 1, cx + radius); i++) {
      const k = (j * width + i) * 4;
      const { h, s, v } = toHsv(data[k], data[k + 1], data[k + 2]);
      n++;
      sx += Math.cos((h * Math.PI) / 180);
      sy += Math.sin((h * Math.PI) / 180);
      ss += s;
      sv += v;
    }
  }
  if (!n) return null;
  let h = (Math.atan2(sy / n, sx / n) * 180) / Math.PI;
  if (h < 0) h += 360;
  const s = ss / n;
  // A patch of white paint or a gray jersey has no color to look for.
  return s < 0.08 ? null : { h, s, v: sv / n };
}

/** A box filter's max (dilate) or min (erode) over a square of `r`, one direction at a time. */
function spread(src: Uint8ClampedArray, w: number, h: number, r: number, grow: boolean): Uint8ClampedArray {
  const pick = grow ? Math.max : Math.min;
  const mid = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = grow ? 0 : 255;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) v = pick(v, src[y * w + k]);
      mid[y * w + x] = v;
    }
  }
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = grow ? 0 : 255;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) v = pick(v, mid[k * w + x]);
      out[y * w + x] = v;
    }
  }
  return out;
}

/** What grass-like means at this looseness: how far the hue may drift and how pale the green may be. */
export function tolerance(looseness: number, grass: Grass) {
  const l = Math.min(MASK.looseness.max, Math.max(MASK.looseness.min, looseness)) / 100;
  return {
    hue: 12 + 46 * l,
    // A pale green is still grass at high looseness; at low looseness only as colored as the turf itself.
    sat: Math.max(0.1, grass.s * (0.55 - 0.3 * l)),
    // A shadowed patch of grass is still grass; a near-black pixel never is.
    val: Math.max(0.12, grass.v * (0.55 - 0.3 * l)),
    feather: 8,
  };
}

/**
 * Which pixels are grass: 255 for grass, 0 for anything else (players, the ball, signs), with soft
 * edges, thin white lines closed over, and the picture's `share` of grass.
 */
export function grassMask(img: Pixels, grass: Grass, looseness: number = MASK.looseness.start): Mask {
  const { data, width: w, height: h } = shrink(img);
  const tol = tolerance(looseness, grass);
  let raw: Uint8ClampedArray = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) {
    const { h: hue, s, v } = toHsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (s < tol.sat || v < tol.val) continue;
    const gap = hueGap(hue, grass.h);
    const near = Math.min(1, Math.max(0, (tol.hue - gap) / tol.feather));
    raw[i] = Math.round(near * 255);
  }
  // Close the lines: a white yard line a pixel or three wide is a gap in the grass, a player is not.
  const r = Math.max(1, Math.round(w / 220));
  raw = spread(spread(raw, w, h, r, true), w, h, r, false);
  // Open the specks: a stray green pixel inside a jersey is not turf.
  raw = spread(spread(raw, w, h, 1, false), w, h, 1, true);
  let on = 0;
  for (let i = 0; i < raw.length; i++) if (raw[i] > 127) on++;
  return { mask: raw, width: w, height: h, share: on / (w * h) };
}

/** The mask as an RGBA picture in one color, for painting it over the frame or using it as a matte. */
export function matte(m: Mask, rgb: [number, number, number] = [255, 255, 255], alpha = 1): Uint8ClampedArray {
  const out = new Uint8ClampedArray(m.width * m.height * 4);
  for (let i = 0; i < m.mask.length; i++) {
    out[i * 4] = rgb[0];
    out[i * 4 + 1] = rgb[1];
    out[i * 4 + 2] = rgb[2];
    out[i * 4 + 3] = Math.round(m.mask[i] * alpha);
  }
  return out;
}

/** The mask as a black and white picture (white is grass), the Mask preview. */
export function matteBw(m: Mask): Uint8ClampedArray {
  const out = new Uint8ClampedArray(m.width * m.height * 4);
  for (let i = 0; i < m.mask.length; i++) {
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = m.mask[i];
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** The sentence under the controls: what was found, in coach words. */
export function maskStatus(m: Mask | null, picked: boolean): string {
  if (!m) return "No grass found here. Tap the grass in the picture to pick it, or try another frame.";
  const pct = Math.round(m.share * 100);
  if (m.share < MASK.minShare) return `Only ${pct}% of this picture reads as grass. Tap the grass to pick it, or try another frame.`;
  return `${picked ? "Grass picked" : "Grass found"}: ${pct}% of the picture. Drawings go under anyone standing on it.`;
}
