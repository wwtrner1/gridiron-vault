import { coneFrom, CONE, eyesAt, pillWidth, posAt, quarterbackId, TONE_COLOR, TONE_INK } from "../lib/lessonMarks";
import type { StepMarks, Tone } from "../lib/lessonMarks";
import type { Lesson } from "../lib/teach";
import type { Point, Scene } from "../lib/types";

/**
 * The marks of a lesson step drawn on the flat field: spotlight pools and rings,
 * the quarterback's vision cone, read-order badges joined by the order he works
 * through, and callouts. Everything is written as plain SVG attributes (no
 * stylesheet), so the video export draws the same picture as the page does.
 * `MarksBelow` goes under the players, `MarksAbove` over them.
 */

const NAVY = "#0B1524";
const FONT = "'Saira Condensed', 'Barlow', system-ui, sans-serif";
const TONES = Object.keys(TONE_COLOR) as Tone[];

type Props = {
  marks: StepMarks;
  lesson: Lesson;
  scene: Scene;
  /** The play's clock. */
  t: number;
  dark: boolean;
  /** Token size, larger on a phone. */
  grow: number;
  /** The picture's top and sides, so a callout stays on it. */
  frame: { x0: number; x1: number; y0: number; y1: number };
};

/** The gradients the marks use, written once into the field's `defs`. */
export function MarkDefs() {
  return (
    <>
      {TONES.map((tn) => (
        <g key={tn}>
          <radialGradient id={`lm-pool-${tn}`}>
            <stop offset="0" stopColor={TONE_COLOR[tn]} stopOpacity="0.6" />
            <stop offset="0.5" stopColor={TONE_COLOR[tn]} stopOpacity="0.24" />
            <stop offset="1" stopColor={TONE_COLOR[tn]} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`lm-cone-${tn}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={TONE_COLOR[tn]} stopOpacity="0.62" />
            <stop offset="0.7" stopColor={TONE_COLOR[tn]} stopOpacity="0.22" />
            <stop offset="1" stopColor={TONE_COLOR[tn]} stopOpacity="0.04" />
          </linearGradient>
          <linearGradient id={`lm-edge-${tn}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={TONE_COLOR[tn]} stopOpacity="0.95" />
            <stop offset="1" stopColor={TONE_COLOR[tn]} stopOpacity="0.1" />
          </linearGradient>
        </g>
      ))}
    </>
  );
}

const sizeOf = (scene: Scene) => new Map(scene.nodes.flatMap((n) => (n.kind === "player" ? [[n.id, n.size] as const] : [])));

/** Under the players: the vision cone, the isolate shade and the spotlight pools and rings. */
export function MarksBelow({ marks, lesson, scene, t, dark, grow }: Props) {
  const sizes = sizeOf(scene);
  const qb = marks.cone ? quarterbackId(scene) : null;
  const eyes = marks.cone && qb ? eyesAt(lesson, t) : null;
  const from = qb && eyes ? posAt(lesson, qb, t) : undefined;
  const cone = from && eyes ? coneFrom(from, eyes.at) : null;
  const shade = marks.isolate ? posAt(lesson, marks.isolate, t) : undefined;
  const at = (id: string): Point | undefined => posAt(lesson, id, t);

  return (
    <g aria-hidden="true" data-marks="below">
      {cone && from && cone.dist > 24 && (
        <g transform={`translate(${from.x} ${from.y}) rotate(${(cone.angle * 180) / Math.PI})`} data-mark="cone">
          <path d={`M0 0 L${cone.length} ${-cone.length * Math.tan(CONE.half)} L${cone.length} ${cone.length * Math.tan(CONE.half)} Z`} fill="url(#lm-cone-cyan)" />
          <path d={`M0 0 L${cone.length} ${-cone.length * Math.tan(CONE.half * 0.42)} L${cone.length} ${cone.length * Math.tan(CONE.half * 0.42)} Z`} fill="url(#lm-cone-cyan)" />
          <path d={`M0 0 L${cone.length} ${-cone.length * Math.tan(CONE.half)}`} stroke="url(#lm-edge-cyan)" strokeWidth={2} fill="none" strokeLinecap="round" />
          <path d={`M0 0 L${cone.length} ${cone.length * Math.tan(CONE.half)}`} stroke="url(#lm-edge-cyan)" strokeWidth={2} fill="none" strokeLinecap="round" />
        </g>
      )}
      {shade && (
        <g data-mark="isolate">
          <radialGradient id="lm-iso" gradientUnits="userSpaceOnUse" cx={shade.x} cy={shade.y} r={190 * grow}>
            <stop offset="0" stopColor={NAVY} stopOpacity="0" />
            <stop offset="0.38" stopColor={NAVY} stopOpacity="0" />
            <stop offset="1" stopColor={dark ? "#030710" : NAVY} stopOpacity={dark ? 0.66 : 0.36} />
          </radialGradient>
          <rect x={-3000} y={-3000} width={7000} height={7000} fill="url(#lm-iso)" />
        </g>
      )}
      {marks.spots.map((s) => {
        const p = at(s.id);
        if (!p) return null;
        const r = (sizes.get(s.id) ?? 36) * grow * 1.2;
        const color = TONE_COLOR[s.tone];
        return (
          <g key={`${s.id}-${s.tone}`} data-mark="spot" data-tone={s.tone}>
            <circle cx={p.x} cy={p.y} r={r * 2.9} fill={`url(#lm-pool-${s.tone})`} />
            <circle className="lm-ring" cx={p.x} cy={p.y} r={r} fill="none" stroke={color} strokeWidth={4.5 * grow} />
            <circle className="lm-ring-outer" cx={p.x} cy={p.y} r={r * 1.34} fill="none" stroke={color} strokeWidth={2 * grow} strokeDasharray={`${5 * grow} ${7 * grow}`} opacity={0.85} />
          </g>
        );
      })}
    </g>
  );
}

/** Over the players: the read badges and the line through them, and the callouts. */
export function MarksAbove({ marks, lesson, scene, t, dark, grow, frame }: Props) {
  const eyes = marks.cone ? eyesAt(lesson, t) : null;
  const reads = [...marks.reads].sort((a, b) => a.n - b.n);
  const badge = (n: number, id: string, end: Point) => {
    const on = eyes ? eyes.read === n : false;
    const k = (on ? 1.2 : 1) * grow;
    const cy = end.y - 26 * grow;
    return (
      <g key={`b${id}`} data-mark="read" data-read={n} data-active={on ? "true" : "false"}>
        <circle cx={end.x} cy={cy} r={30 * k} fill="url(#lm-pool-gold)" />
        <circle cx={end.x} cy={cy} r={14 * k} fill={TONE_COLOR.gold} stroke={on ? "#FFFFFF" : NAVY} strokeWidth={2.6 * k} />
        <text x={end.x} y={cy + 5.4 * k} textAnchor="middle" fontSize={16 * k} fontWeight={800} fill={NAVY} fontFamily="'IBM Plex Mono', monospace">
          {n}
        </text>
      </g>
    );
  };
  const joined = reads.length > 1 ? reads.map((r) => `${r.end.x},${r.end.y - 26 * grow}`).join(" ") : null;

  return (
    <g aria-hidden="true" data-marks="above">
      {joined && (
        <g data-mark="progression" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <polyline points={joined} stroke={TONE_COLOR.gold} strokeOpacity={0.2} strokeWidth={9 * grow} />
          <polyline points={joined} stroke={TONE_COLOR.gold} strokeOpacity={0.9} strokeWidth={2.6 * grow} strokeDasharray={`${9 * grow} ${7 * grow}`} />
        </g>
      )}
      {reads.map((r) => badge(r.n, r.id, r.end))}
      {marks.callouts.map((c) => {
        const p = posAt(lesson, c.id, t);
        if (!p) return null;
        const size = 15 * grow;
        const w = pillWidth(c.text, size);
        const h = size * 1.75;
        const tail = 7 * grow;
        const lift = sizeOfNode(scene, c.id) * grow * 1.2 + 14 * grow;
        const up = p.y - lift - h - tail > frame.y0 + 4;
        const x = Math.max(frame.x0 + w / 2 + 6, Math.min(frame.x1 - w / 2 - 6, p.x));
        const y = up ? p.y - lift - h - tail : p.y + lift + tail;
        const ty = up ? y + h : y;
        const color = TONE_COLOR[c.tone];
        return (
          <g key={`c${c.id}`} data-mark="callout" data-tone={c.tone}>
            <rect x={x - w / 2} y={y + 3} width={w} height={h} rx={h / 2.6} fill="#000" opacity={dark ? 0.5 : 0.28} />
            <path d={up ? `M${p.x - tail} ${ty - 1} L${p.x} ${ty + tail} L${p.x + tail} ${ty - 1} Z` : `M${p.x - tail} ${ty + 1} L${p.x} ${ty - tail} L${p.x + tail} ${ty + 1} Z`} fill={color} stroke={NAVY} strokeWidth={2} strokeLinejoin="round" />
            <rect x={x - w / 2} y={y} width={w} height={h} rx={h / 2.6} fill={color} stroke={NAVY} strokeWidth={2} />
            <text x={x} y={y + h / 2 + size * 0.34} textAnchor="middle" fontSize={size} fontWeight={800} letterSpacing="0.06em" fill={TONE_INK[c.tone]} fontFamily={FONT}>
              {c.text}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function sizeOfNode(scene: Scene, id: string): number {
  const n = scene.nodes.find((x) => x.id === id);
  return n?.kind === "player" ? n.size : 36;
}
