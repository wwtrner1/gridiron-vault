import { useEffect, useRef, useState } from "react";
import { FIRST_CROP, PHOTO_H, PHOTO_W, ZOOM_MAX, cropRect, drawCrop, openPhoto, photoFromCrop } from "../lib/playerPhoto";
import type { Crop, OpenPhoto } from "../lib/playerPhoto";
import "../styles/playercard.css";

/**
 * Frames a picture the coach just chose before it becomes a player's picture:
 * drag the picture, or use the zoom and position sliders (they work with a
 * keyboard and a thumb too). Nothing is saved until Use this picture.
 */
export function PhotoCropper({ file, name, onUse, onCancel }: { file: File; name: string; onUse: (photo: string) => void; onCancel: () => void }) {
  const [photo, setPhoto] = useState<OpenPhoto | null>(null);
  const [error, setError] = useState("");
  const [crop, setCrop] = useState<Crop>(FIRST_CROP);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; crop: Crop } | null>(null);

  useEffect(() => {
    let live: OpenPhoto | null = null;
    let gone = false;
    openPhoto(file)
      .then((p) => {
        if (gone) return p.release();
        live = p;
        setPhoto(p);
      })
      .catch((e: Error) => !gone && setError(e.message));
    return () => {
      gone = true;
      live?.release();
    };
  }, [file]);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (photo && ctx) drawCrop(ctx, photo, crop);
  }, [photo, crop]);

  const set = (patch: Partial<Crop>) => setCrop((c) => ({ ...c, ...patch }));
  const room = photo ? cropRect(photo.w, photo.h, crop) : null;

  const use = () => {
    if (!photo) return;
    try {
      onUse(photoFromCrop(photo, crop));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="pcrop" role="group" aria-label={`Frame the picture for ${name}`}>
      {error ? (
        <p className="hub-error" role="alert">
          {error}
        </p>
      ) : (
        <>
          <div
            className="pcrop-frame"
            style={{ aspectRatio: `${PHOTO_W} / ${PHOTO_H}` }}
            onPointerDown={(e) => {
              if (!photo) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, crop };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !photo || !room) return;
              const box = e.currentTarget.getBoundingClientRect();
              // Dragging the picture right shows more of its left edge: the window moves the other way.
              const spare = (len: number, sub: number) => Math.max(1e-6, len - sub);
              const first = cropRect(photo.w, photo.h, d.crop);
              const x = d.crop.x - ((e.clientX - d.x) * (first.sw / box.width)) / spare(photo.w, first.sw);
              const y = d.crop.y - ((e.clientY - d.y) * (first.sh / box.height)) / spare(photo.h, first.sh);
              set({ x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            <canvas ref={canvas} width={PHOTO_W} height={PHOTO_H} aria-label="Preview of the picture as framed" role="img" />
            {!photo && <span className="pcrop-wait">Opening the picture…</span>}
          </div>
          <label className="pcrop-row">
            <span>Zoom</span>
            <input type="range" min={1} max={ZOOM_MAX} step={0.05} value={crop.zoom} onChange={(e) => set({ zoom: Number(e.target.value) })} aria-label="Zoom" />
          </label>
          <label className="pcrop-row">
            <span>Left or right</span>
            <input type="range" min={0} max={1} step={0.01} value={crop.x} onChange={(e) => set({ x: Number(e.target.value) })} aria-label="Move the picture left or right" />
          </label>
          <label className="pcrop-row">
            <span>Up or down</span>
            <input type="range" min={0} max={1} step={0.01} value={crop.y} onChange={(e) => set({ y: Number(e.target.value) })} aria-label="Move the picture up or down" />
          </label>
          <p className="hint pcrop-hint">Drag the picture to move it. Put the face in the upper half; the roster shows a circle from the top.</p>
        </>
      )}
      <div className="fo-actions">
        {!error && (
          <button type="button" className="btn btn-primary btn-sm" disabled={!photo} onClick={use}>
            Use this picture
          </button>
        )}
        <button type="button" className="btn btn-quiet btn-sm" onClick={onCancel}>
          {error ? "Close" : "Cancel"}
        </button>
      </div>
    </div>
  );
}
