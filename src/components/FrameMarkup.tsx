import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useDialogFocus } from "../lib/dialogFocus";
import { MARK_COLORS, markPath, noteTime, thin, type Mark } from "../lib/filmNotes";
import { findGrass, grassAt, grassMask, matte, matteBw, maskStatus, MASK, shrink, type Grass, type Mask, type Pixels } from "../lib/autoMask";
import "../styles/framemarkup.css";

/**
 * Mark up one frame of the coach's own clip, with Auto Mask: the drawing can run UNDER the players
 * (a spotlight ring on the turf that a receiver stands over, an arrow a defender walks across)
 * because the grass is found in the picture and the marks are only painted where there is grass.
 * Nothing is uploaded: the frame stays on this computer and "Save picture" downloads a PNG.
 * A clip from the coach's own computer is same-origin to the page, so its pixels can be read; a
 * YouTube frame never can, which is why this opens only on an attached clip.
 */

type Kind = Mark["kind"] | "spot";
type FMark = { kind: Kind; color: string; pts: [number, number][] };

const TOOLS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "spot", label: "Spotlight", hint: "Press on a player's feet and drag out to size the ring." },
  { kind: "arrow", label: "Arrow", hint: "Drag from where the player is to where he goes." },
  { kind: "circle", label: "Circle", hint: "Drag across the area to circle." },
  { kind: "free", label: "Pen", hint: "Draw a route with your finger or the mouse." },
];
const VIEWS = [
  { id: "picture", label: "Picture" },
  { id: "grass", label: "Grass" },
  { id: "mask", label: "Mask" },
] as const;
type View = (typeof VIEWS)[number]["id"];

const BOX_W = 1000;
const MAX_W = 1600;
const MAX_MARKS = 24;

/** A drawing's marks onto a canvas whose width is `scale` times the 1000-wide box. */
function strokeMarks(ctx: CanvasRenderingContext2D, marks: FMark[], scale: number) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const m of marks) {
    if (m.kind === "spot") {
      const [c, e] = [m.pts[0], m.pts[m.pts.length - 1]];
      const r = Math.max(24, Math.hypot(e[0] - c[0], e[1] - c[1]));
      // A ring lying on the ground: wider than tall, with a soft pool of color inside it.
      const ring = (k: number) => {
        ctx.beginPath();
        ctx.ellipse(c[0], c[1], r * k, r * k * 0.4, 0, 0, Math.PI * 2);
      };
      ring(1);
      ctx.fillStyle = m.color + "40";
      ctx.fill();
      ctx.lineWidth = 12;
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.strokeStyle = m.color;
      ctx.stroke();
      ring(0.62);
      ctx.lineWidth = 3;
      ctx.strokeStyle = m.color + "cc";
      ctx.stroke();
      continue;
    }
    const path = new Path2D(markPath({ kind: m.kind, color: m.color, pts: m.pts } as Mark));
    ctx.lineWidth = 12;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.stroke(path);
    ctx.lineWidth = 7;
    ctx.strokeStyle = m.color;
    ctx.stroke(path);
  }
  ctx.restore();
}

type Frame = { frame: HTMLCanvasElement; work: Pixels; w: number; h: number; at: number; boxH: number };

const canvasOf = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

/** A mask (or any RGBA picture) as a small canvas that can be stretched over the frame. */
function pictureCanvas(rgba: Uint8ClampedArray, w: number, h: number) {
  const c = canvasOf(w, h);
  c.getContext("2d")!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return c;
}

const slug = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "frame";

export function FrameMarkup({ video, name, onClose }: { video: HTMLVideoElement; name: string; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLCanvasElement>(null);
  useDialogFocus(panel, onClose);

  // The frame is taken once, when the dialog opens: where the coach paused the clip.
  const grab = useMemo((): Frame | string => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return "This clip hasn't loaded a picture yet. Play it for a moment, pause on the frame, and try again.";
    const w = Math.min(vw, MAX_W);
    const h = Math.round((vh * w) / vw);
    try {
      const frame = canvasOf(w, h);
      const ctx = frame.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(video, 0, 0, w, h);
      const work: Pixels = shrink(ctx.getImageData(0, 0, w, h));
      return { frame, work, w, h, at: video.currentTime, boxH: Math.round((BOX_W * h) / w) };
    } catch {
      return "This browser wouldn't let us read the picture from the clip. Attach the clip again, or try another browser.";
    }
    // The video element is the same one for the life of the dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const g = typeof grab === "string" ? null : grab;
  const [marks, setMarks] = useState<FMark[]>([]);
  const [live, setLive] = useState<FMark | null>(null);
  const [tool, setTool] = useState<Kind>("spot");
  const [color, setColor] = useState<string>(MARK_COLORS[0].value);
  const [auto, setAuto] = useState(true);
  const [loose, setLoose] = useState<number>(MASK.looseness.start);
  const [grass, setGrass] = useState<Grass | null>(() => (g ? findGrass(g.work) : null));
  const [picked, setPicked] = useState(false);
  const [picking, setPicking] = useState(false);
  const [view, setView] = useState<View>("picture");
  const [status, setStatus] = useState("");

  const mask: Mask | null = useMemo(() => (g && grass ? grassMask(g.work, grass, loose) : null), [g, grass, loose]);
  const usable = !!mask && mask.share >= MASK.minShare;
  const masking = auto && usable;

  // The mask as pictures the canvas can stretch over the frame.
  const pictures = useMemo(() => {
    if (!mask) return null;
    return {
      matte: pictureCanvas(matte(mask), mask.width, mask.height),
      tint: pictureCanvas(matte(mask, [0, 229, 255], 0.5), mask.width, mask.height),
      bw: pictureCanvas(matteBw(mask), mask.width, mask.height),
    };
  }, [mask]);

  // One painter for the screen and for the saved picture: frame, then the marks (under the players when Auto Mask is on).
  const paint = useCallback(
    (target: HTMLCanvasElement) => {
      if (!g) return;
      const ctx = target.getContext("2d")!;
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(g.frame, 0, 0);
      if (view === "mask" && pictures) {
        ctx.drawImage(pictures.bw, 0, 0, g.w, g.h);
        return;
      }
      if (view === "grass" && pictures) {
        ctx.drawImage(pictures.tint, 0, 0, g.w, g.h);
        return;
      }
      const layer = canvasOf(g.w, g.h);
      const lctx = layer.getContext("2d")!;
      strokeMarks(lctx, live ? [...marks, live] : marks, g.w / BOX_W);
      if (masking && pictures) {
        lctx.globalCompositeOperation = "destination-in";
        lctx.imageSmoothingEnabled = true;
        lctx.imageSmoothingQuality = "high";
        lctx.drawImage(pictures.matte, 0, 0, g.w, g.h);
      }
      ctx.drawImage(layer, 0, 0);
    },
    [g, view, pictures, marks, live, masking],
  );

  useEffect(() => {
    if (shown.current) paint(shown.current);
  }, [paint]);

  useEffect(() => {
    if (!g) return;
    setStatus(maskStatus(mask, picked));
  }, [g, mask, picked]);

  // Drawing and tapping on the picture.
  const spot = (e: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const boxH = g ? g.boxH : 563;
    return [Math.round(((e.clientX - r.left) / r.width) * BOX_W), Math.round(((e.clientY - r.top) / r.height) * boxH)];
  };
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!g || view !== "picture") return;
    if (picking) {
      const r = e.currentTarget.getBoundingClientRect();
      const found = grassAt(g.work, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      setPicking(false);
      if (!found) return setStatus("That spot isn't colored enough to be grass. Tap a patch of turf.");
      setGrass(found);
      setPicked(true);
      setAuto(true);
      return;
    }
    if (marks.length >= MAX_MARKS) return setStatus(`That's the most marks one picture can hold (${MAX_MARKS}). Undo one first.`);
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = spot(e);
    setLive({ kind: tool, color, pts: [p, p] });
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!live) return;
    const p = spot(e);
    setLive({ ...live, pts: live.kind === "free" ? [...live.pts, p] : [live.pts[0], p] });
  };
  const up = () => {
    if (!live) return;
    const [a, b] = [live.pts[0], live.pts[live.pts.length - 1]];
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]) > 12 || live.pts.length > 4;
    // A tap with the Spotlight is a ring of the usual size; any other tool needs a drag.
    if (live.kind === "spot" && !far) setMarks([...marks, { ...live, pts: [a, [a[0] + 46, a[1]]] }]);
    else if (far) setMarks([...marks, { ...live, pts: live.kind === "free" ? thin(live.pts) : [a, b] }]);
    setLive(null);
  };

  const save = () => {
    if (!g) return;
    const out = canvasOf(g.w, g.h);
    paint(out);
    out.toBlob((blob) => {
      if (!blob) return setStatus("This browser couldn't make the picture. Try a smaller clip.");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug(name)}-frame-${noteTime(g.at).replace(":", "m")}s.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatus("Saved. The picture is in your downloads.");
    }, "image/png");
  };

  const tip = TOOLS.find((t) => t.kind === tool)?.hint ?? "";
  const stageH = g ? g.boxH : 563;

  return (
    <div className="fm" role="dialog" aria-modal="true" aria-labelledby="fm-h" ref={panel} tabIndex={-1}>
      <header className="fm-top">
        <h2 id="fm-h">
          Mark up this frame
          {g && <span>{noteTime(g.at)} in the clip</span>}
        </h2>
        <button type="button" className="btn btn-outline-dark" onClick={onClose}>
          Back to the clip
        </button>
      </header>

      {!g ? (
        <div className="fm-body">
          <p className="fm-note" role="alert">
            {typeof grab === "string" ? grab : ""}
          </p>
        </div>
      ) : (
        <div className="fm-body">
          <div className="fm-stage" style={{ aspectRatio: `${BOX_W} / ${stageH}` }}>
            <canvas
              ref={shown}
              width={g.w}
              height={g.h}
              className={`fm-canvas${picking ? " is-picking" : ""}${view !== "picture" ? " is-view" : ""}`}
              role="img"
              aria-label={`Paused frame at ${noteTime(g.at)} with ${marks.length} ${marks.length === 1 ? "mark" : "marks"}${masking ? ", drawn under the players" : ""}. Drag on the picture to draw.`}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => setLive(null)}
            />
          </div>

          <div className="fm-side">
            <section className="fm-group" aria-labelledby="fm-draw">
              <h3 id="fm-draw">Draw</h3>
              <div role="radiogroup" aria-label="Mark" className="fm-chips">
                {TOOLS.map((t) => (
                  <button key={t.kind} type="button" role="radio" aria-checked={tool === t.kind} className={`fm-chip${tool === t.kind ? " is-on" : ""}`} onClick={() => setTool(t.kind)}>
                    {t.label}
                  </button>
                ))}
              </div>
              <div role="radiogroup" aria-label="Pen color" className="fm-chips">
                {MARK_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    role="radio"
                    aria-checked={color === c.value}
                    aria-label={c.name}
                    className={`fm-swatch${color === c.value ? " is-on" : ""}`}
                    style={{ background: c.value }}
                    onClick={() => setColor(c.value)}
                  />
                ))}
              </div>
              <p className="fm-note">{tip}</p>
              <div className="fm-row">
                <button type="button" className="btn btn-outline-dark btn-sm" disabled={!marks.length} onClick={() => setMarks(marks.slice(0, -1))}>
                  Undo mark
                </button>
                <button type="button" className="btn btn-outline-dark btn-sm" disabled={!marks.length} onClick={() => setMarks([])}>
                  Clear marks
                </button>
              </div>
            </section>

            <section className="fm-group" aria-labelledby="fm-mask">
              <h3 id="fm-mask">Auto Mask</h3>
              <label className="fm-switch">
                <input type="checkbox" role="switch" checked={auto} disabled={!usable} onChange={(e) => setAuto(e.target.checked)} />
                <span>Marks go under the players</span>
              </label>
              <label className="fm-range">
                <span>Looseness</span>
                <input
                  type="range"
                  min={MASK.looseness.min}
                  max={MASK.looseness.max}
                  step={5}
                  value={loose}
                  disabled={!grass}
                  aria-valuetext={`${loose} of 100: ${loose < 35 ? "tight on the turf color" : loose > 65 ? "every shade of green" : "the usual turf"}`}
                  onChange={(e) => setLoose(Number(e.target.value))}
                />
              </label>
              <div className="fm-row">
                <button
                  type="button"
                  className="btn btn-outline-dark btn-sm"
                  onClick={() => {
                    const found = findGrass(g.work);
                    setGrass(found);
                    setPicked(false);
                    setPicking(false);
                    if (found) setAuto(true);
                  }}
                >
                  Find the grass
                </button>
                <button type="button" className="btn btn-outline-dark btn-sm" aria-pressed={picking} onClick={() => setPicking((p) => !p)}>
                  {picking ? "Now tap the grass" : "Tap the grass"}
                </button>
              </div>
              <div role="radiogroup" aria-label="Preview" className="fm-chips">
                {VIEWS.map((v) => (
                  <button key={v.id} type="button" role="radio" aria-checked={view === v.id} disabled={v.id !== "picture" && !mask} className={`fm-chip${view === v.id ? " is-on" : ""}`} onClick={() => setView(v.id)}>
                    {v.label}
                  </button>
                ))}
              </div>
              <p className="fm-note" role="status" aria-live="polite">
                {status}
              </p>
              <p className="fm-note fm-fine">Players in grass-green uniforms can't be told from the turf: lower the Looseness, or turn Auto Mask off.</p>
            </section>

            <div className="fm-row fm-save">
              <button type="button" className="btn btn-primary" onClick={save}>
                Save picture
              </button>
            </div>
            <p className="fm-note fm-fine">The frame stays on this computer. Save picture downloads a PNG you can text, email or drop in a slide.</p>
          </div>
        </div>
      )}
    </div>
  );
}
