import { PHOTO_MAX_CHARS } from "./teamHub";

/**
 * A player picture is a portrait, four across to five down (the shape of the
 * picture on a player card), cropped from the coach's own photo and kept this
 * many pixels. The roster and depth chart show it in a circle (the face sits
 * high, so they look at the top of it); the player card shows all of it.
 */
export const PHOTO_W = 192;
export const PHOTO_H = 240;
const ASPECT = PHOTO_W / PHOTO_H;

export class PhotoError extends Error {}

/** Where the crop sits: `zoom` 1 shows as much of the picture as fits the frame; `x` and `y` run 0 to 1 across the room left over. */
export type Crop = { zoom: number; x: number; y: number };

/** Faces sit in the top half of most team pictures, so the first crop leans up. */
export const FIRST_CROP: Crop = { zoom: 1, x: 0.5, y: 0.3 };
export const ZOOM_MAX = 4;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The part of a w by h picture the crop takes, in the picture's own pixels. Pure, so it can be tested without a canvas. */
export function cropRect(w: number, h: number, crop: Crop): { sx: number; sy: number; sw: number; sh: number } {
  // The biggest frame of the card's shape that fits in the picture, then zoomed in.
  const bw = w / h > ASPECT ? h * ASPECT : w;
  const bh = w / h > ASPECT ? h : w / ASPECT;
  const zoom = clamp(crop.zoom, 1, ZOOM_MAX);
  const sw = bw / zoom;
  const sh = bh / zoom;
  return { sx: (w - sw) * clamp(crop.x, 0, 1), sy: (h - sh) * clamp(crop.y, 0, 1), sw, sh };
}

/** A picture the coach chose, opened and ready to crop. `release` frees it. */
export type OpenPhoto = { img: HTMLImageElement; w: number; h: number; release: () => void };

/** Opens a picture file, or says in coach words why it can't be used. Phones' HEIC pictures only open where the browser can read them (Safari). */
export async function openPhoto(file: File): Promise<OpenPhoto> {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) throw new PhotoError("Choose a picture: a JPG, PNG or WebP.");
  if (file.size > 15 * 1024 * 1024) throw new PhotoError("That picture is over 15 MB. Choose a smaller copy.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new PhotoError("That picture didn't open here. Save it as a JPG and try again."));
      i.src = url;
    });
    return { img, w: img.naturalWidth || PHOTO_W, h: img.naturalHeight || PHOTO_H, release: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/** Draws the crop of a picture onto a canvas of the card's size. */
export function drawCrop(ctx: CanvasRenderingContext2D, photo: Pick<OpenPhoto, "img" | "w" | "h">, crop: Crop) {
  const { sx, sy, sw, sh } = cropRect(photo.w, photo.h, crop);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PHOTO_W, PHOTO_H);
  ctx.drawImage(photo.img, sx, sy, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
}

/**
 * The crop as a small JPEG data URL, so it lives with the player (in this
 * browser, on the account, in a Front Office roster) and prints on the card
 * and the depth chart without another download.
 */
export function photoFromCrop(photo: Pick<OpenPhoto, "img" | "w" | "h">, crop: Crop): string {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_W;
  canvas.height = PHOTO_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("This browser can't shrink pictures. Try another browser.");
  drawCrop(ctx, photo, crop);
  for (const q of [0.84, 0.72, 0.6, 0.48, 0.36]) {
    const data = canvas.toDataURL("image/jpeg", q);
    if (data.length <= PHOTO_MAX_CHARS) return data;
  }
  throw new PhotoError("That picture is too detailed to keep. Try a simpler one.");
}

/** A picture file straight to a player picture with the first crop (the depth chart's tap-a-circle). */
export async function photoFromFile(file: File, crop: Crop = FIRST_CROP): Promise<string> {
  const photo = await openPhoto(file);
  try {
    return photoFromCrop(photo, crop);
  } finally {
    photo.release();
  }
}

/** "CC" for Casen Crawford: shown when a player has no picture. */
export const initials = (first: string, last: string) => `${first.trim()[0] ?? ""}${last.trim()[0] ?? ""}`.toUpperCase() || "?";
