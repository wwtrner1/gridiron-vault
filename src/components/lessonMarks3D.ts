import * as THREE from "three";
import { CONE, TONE_COLOR, TONE_INK, coneFrom } from "../lib/lessonMarks";
import type { StepMarks, Tone } from "../lib/lessonMarks";
import type { Point } from "../lib/types";

/**
 * The lesson's marks on the 3D field: spotlight pools and rings laid on the
 * grass, the quarterback's vision cone fanned across it, read-order badges joined by a dashed line, and
 * callout pills. The same `StepMarks` the flat field and the video draw, so every
 * picture of a step marks the same things. Everything here is cached or built
 * once a step; a frame only moves what the players moved.
 */

const NAVY = "#0B1524";
const FONT = "'Saira Condensed', 'Barlow', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', monospace";

/** Textures shared by every picture of a visit. `userData.keep` tells the stage's cleanup to leave them. */
const kept = new Map<string, THREE.CanvasTexture>();
function texture(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const hit = kept.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  tx.userData.keep = true;
  kept.set(key, tx);
  return tx;
}

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** A soft dark patch under a player, for a picture drawn without shadows. */
export const blobTexture = () =>
  texture("blob", 64, 64, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, "rgba(0,0,0,.6)");
    r.addColorStop(0.55, "rgba(0,0,0,.3)");
    r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });

/** The spotlight decal: a pool of light, a solid ring and a dashed ring, laid flat on a plane `SPOT.size` yards across. */
const SPOT = { size: 11, ring: 1.95, ringW: 0.34, outer: 2.6, outerW: 0.13 };
const spotTexture = (tone: Tone) =>
  texture(`spot-${tone}`, 256, 256, (g, w) => {
    const c = w / 2;
    const k = w / SPOT.size;
    const color = TONE_COLOR[tone];
    const pool = g.createRadialGradient(c, c, 0, c, c, c);
    pool.addColorStop(0, rgba(color, 0.6));
    pool.addColorStop(0.5, rgba(color, 0.22));
    pool.addColorStop(1, rgba(color, 0));
    g.fillStyle = pool;
    g.fillRect(0, 0, w, w);
    g.strokeStyle = color;
    g.lineWidth = SPOT.ringW * k;
    g.beginPath();
    g.arc(c, c, SPOT.ring * k, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = SPOT.outerW * k;
    g.setLineDash([0.6 * k, 0.8 * k]);
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(c, c, SPOT.outer * k, 0, Math.PI * 2);
    g.stroke();
  });

/** The cone's fill fades with distance from the quarterback; its edges fade a little less. */
const fadeTexture = (key: string, stops: [number, number][], color: string) =>
  texture(key, 256, 4, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, w, 0);
    for (const [at, a] of stops) r.addColorStop(at, rgba(color, a));
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
const coneFill = () => fadeTexture("cone-fill", [[0, 0.62], [0.7, 0.22], [1, 0.04]], TONE_COLOR.cyan);
const coneEdge = () => fadeTexture("cone-edge", [[0, 0.95], [1, 0.1]], TONE_COLOR.cyan);

/** A numbered gold badge; the one the quarterback's eyes are on wears a white edge and a wider glow. */
const badgeTexture = (n: number, on: boolean) =>
  texture(`badge-${n}-${on ? 1 : 0}`, 192, 192, (g, w) => {
    const c = w / 2;
    const glow = g.createRadialGradient(c, c, 20, c, c, c);
    glow.addColorStop(0, rgba(TONE_COLOR.gold, on ? 0.75 : 0.5));
    glow.addColorStop(1, rgba(TONE_COLOR.gold, 0));
    g.fillStyle = glow;
    g.fillRect(0, 0, w, w);
    g.beginPath();
    g.arc(c, c, 54, 0, Math.PI * 2);
    g.fillStyle = TONE_COLOR.gold;
    g.fill();
    g.lineWidth = on ? 11 : 9;
    g.strokeStyle = on ? "#FFFFFF" : NAVY;
    g.stroke();
    g.fillStyle = NAVY;
    g.font = `800 ${n > 9 ? 56 : 74}px ${MONO}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), c, c + 4);
  });

let ruler: CanvasRenderingContext2D | null = null;
const measure = (text: string, font: string) => {
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = font;
  return ruler.measureText(text).width;
};

/** A callout pill with a tail pointing down at the player, in a tone's color. */
function pillTexture(text: string, tone: Tone): { tx: THREE.CanvasTexture; w: number; h: number } {
  const font = `800 44px ${FONT}`;
  const w = Math.ceil(measure(text, font)) + 64;
  const h = 100;
  const tx = texture(`pill-${tone}-${text}`, w, h, (g) => {
    const color = TONE_COLOR[tone];
    g.lineJoin = "round";
    g.lineWidth = 5;
    g.strokeStyle = NAVY;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(w / 2 - 15, 62);
    g.lineTo(w / 2, 92);
    g.lineTo(w / 2 + 15, 62);
    g.closePath();
    g.fill();
    g.stroke();
    g.shadowColor = "rgba(0,0,0,.5)";
    g.shadowBlur = 10;
    g.shadowOffsetY = 4;
    g.beginPath();
    g.roundRect(4, 4, w - 8, 64, 24);
    g.fill();
    g.shadowColor = "transparent";
    g.stroke();
    g.fillStyle = TONE_INK[tone];
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, 38);
  });
  return { tx, w, h };
}

/** A flat strip along a line on the grass. */
export function strip(pts: THREE.Vector2[], width: number, y: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const d = new THREE.Vector2(b.x - a.x, b.y - a.y).normalize();
    const nx = -d.y * (width / 2);
    const nz = d.x * (width / 2);
    pos.push(pts[i].x + nx, y, pts[i].y + nz, pts[i].x - nx, y, pts[i].y - nz);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Splits a line into dashes (a dashed or motion line in the drawing). */
export function dashes(pts: THREE.Vector2[], on: number, off: number): THREE.Vector2[][] {
  const out: THREE.Vector2[][] = [];
  let cur: THREE.Vector2[] = [pts[0]];
  let left = on;
  let drawing = true;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1].clone();
    const b = pts[i];
    let seg = a.distanceTo(b);
    while (seg > left) {
      const p = a.clone().lerp(b, left / seg);
      if (drawing) {
        cur.push(p);
        out.push(cur);
      } else cur = [p];
      seg -= left;
      a = p;
      drawing = !drawing;
      left = drawing ? on : off;
    }
    left -= seg;
    if (drawing) cur.push(b.clone());
  }
  if (drawing && cur.length > 1) out.push(cur);
  return out;
}

const FAN = 18;
/** A fan of triangles from one point, its texture running from the point (u 0) out to the arc (u 1). */
function fanGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((FAN + 2) * 3), 3));
  const uv = new Float32Array((FAN + 2) * 2);
  uv[0] = 0;
  uv[1] = 0.5;
  for (let i = 0; i <= FAN; i++) {
    uv[(i + 1) * 2] = 1;
    uv[(i + 1) * 2 + 1] = i / FAN;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const idx: number[] = [];
  for (let i = 0; i < FAN; i++) idx.push(0, i + 1, i + 2);
  g.setIndex(idx);
  return g;
}

function setFan(g: THREE.BufferGeometry, from: THREE.Vector2, angle: number, length: number, half: number, y: number) {
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  p.setXYZ(0, from.x, y, from.y);
  for (let i = 0; i <= FAN; i++) {
    const a = angle - half + (2 * half * i) / FAN;
    p.setXYZ(i + 1, from.x + Math.cos(a) * length, y, from.y + Math.sin(a) * length);
  }
  p.needsUpdate = true;
}

/** One edge of the cone: a thin quad from the quarterback out along the edge. */
function edgeGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]), 2));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  return g;
}

function setEdge(g: THREE.BufferGeometry, from: THREE.Vector2, angle: number, length: number, half: number, side: number, width: number, y: number) {
  const a = angle + side * half;
  const tip = new THREE.Vector2(from.x + Math.cos(a) * length, from.y + Math.sin(a) * length);
  const nx = -Math.sin(a) * (width / 2);
  const nz = Math.cos(a) * (width / 2);
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  p.setXYZ(0, from.x + nx, y, from.y + nz);
  p.setXYZ(1, from.x - nx, y, from.y - nz);
  p.setXYZ(2, tip.x + nx, y, tip.y + nz);
  p.setXYZ(3, tip.x - nx, y, tip.y - nz);
  p.needsUpdate = true;
}

/** Frees what a built mark owns. The textures are shared and stay. */
function release(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) m.dispose();
  });
}

/** What the layer needs to know about the picture at this moment, all in world yards (x across, y up the field). */
export type MarkCtx = {
  /** Where a player is on screen now. */
  at: (id: string) => THREE.Vector2 | undefined;
  /** A drawing point on the grass. */
  world: (p: Point) => THREE.Vector2;
  /** The quarterback now, and where his eyes are (read 1, then the next, then the target). */
  qb: THREE.Vector2 | null;
  eyes: { at: THREE.Vector2; read: number } | null;
  /** A player whose own helmet is the camera: nothing is drawn around him. */
  hidden: string | null;
  dark: boolean;
};

const GROUND = { spot: 0.075, cone: 0.085, ribbon: 0.07, dot: 0.072 };
/** Pulled toward the camera a hair, so a decal never flickers against the turf. */
const decal = (extra: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra });

export class MarkLayer {
  readonly group = new THREE.Group();
  /** What is drawn, in words, for the canvas's `data-marks` (a picture can't be read by a test). */
  summary = "";
  private sig = "";
  private spots: { id: string; mesh: THREE.Mesh }[] = [];
  private callouts: { id: string; sprite: THREE.Sprite }[] = [];
  private badges: { n: number; sprite: THREE.Sprite }[] = [];
  private cone: { fill: THREE.Mesh; core: THREE.Mesh; a: THREE.Mesh; b: THREE.Mesh } | null = null;

  /** Drops everything, so the next update draws it again (the play or its look changed). */
  reset() {
    this.sig = "";
    this.clear();
  }

  private clear() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      release(o);
    }
    this.spots = [];
    this.callouts = [];
    this.badges = [];
    this.cone = null;
  }

  dispose() {
    this.clear();
  }

  update(marks: StepMarks, c: MarkCtx) {
    const sig = [
      c.dark ? "n" : "d",
      marks.spots.map((s) => `${s.id}:${s.tone}`).join(","),
      marks.isolate ?? "",
      marks.cone ? "cone" : "",
      marks.reads.map((r) => `${r.n}:${r.id}:${r.end.x.toFixed(1)},${r.end.y.toFixed(1)}`).join(","),
      marks.callouts.map((k) => `${k.id}:${k.text}:${k.tone}`).join(","),
    ].join("|");
    if (sig !== this.sig) {
      this.sig = sig;
      this.clear();
      this.build(marks, c);
    }
    this.place(marks, c);
  }

  private build(marks: StepMarks, c: MarkCtx) {
    const blend = c.dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    for (const s of marks.spots) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SPOT.size, SPOT.size), decal({ map: spotTexture(s.tone), blending: blend }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.spots.push({ id: s.id, mesh });
    }
    if (marks.cone) {
      const fill = new THREE.Mesh(fanGeometry(), decal({ map: coneFill(), blending: blend }));
      const core = new THREE.Mesh(fanGeometry(), decal({ map: coneFill(), blending: blend }));
      const a = new THREE.Mesh(edgeGeometry(), decal({ map: coneEdge(), blending: blend }));
      const b = new THREE.Mesh(edgeGeometry(), decal({ map: coneEdge(), blending: blend }));
      for (const m of [fill, core, a, b]) {
        m.frustumCulled = false;
        m.renderOrder = 3;
        this.group.add(m);
      }
      this.cone = { fill, core, a, b };
    }
    const reads = [...marks.reads].sort((x, y) => x.n - y.n);
    if (reads.length > 1) {
      const line = reads.map((r) => c.world(r.end));
      const wide = new THREE.Mesh(strip(line, 1, GROUND.ribbon), decal({ color: TONE_COLOR.gold, opacity: 0.18, blending: THREE.AdditiveBlending }));
      this.group.add(wide);
      for (const part of dashes(line, 1.1, 0.8)) if (part.length > 1) this.group.add(new THREE.Mesh(strip(part, 0.26, GROUND.ribbon + 0.004), decal({ color: TONE_COLOR.gold, opacity: 0.95 })));
    }
    for (const r of reads) {
      const at = c.world(r.end);
      const dot = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), decal({ map: spotTexture("gold"), blending: blend, opacity: 0.8 }));
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(at.x, GROUND.dot, at.y);
      dot.renderOrder = 2;
      this.group.add(dot);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(r.n, false), depthTest: false, transparent: true }));
      sprite.renderOrder = 12;
      sprite.userData.size = [1.2, 1.2];
      sprite.userData.fit = [0.06, 0.9, 3.4];
      sprite.position.set(at.x, 4.2, at.y);
      sprite.scale.set(1.2, 1.2, 1);
      this.group.add(sprite);
      this.badges.push({ n: r.n, sprite });
    }
    for (const k of marks.callouts) {
      const { tx, w, h } = pillTexture(k.text, k.tone);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true }));
      sprite.center.set(0.5, 0.06);
      sprite.renderOrder = 13;
      const base = 1.9;
      sprite.userData.size = [(w / h) * base, base];
      sprite.userData.fit = [0.085, 0.55, 3.4];
      sprite.userData.callout = k.id;
      sprite.scale.set((w / h) * base, base, 1);
      this.group.add(sprite);
      this.callouts.push({ id: k.id, sprite });
    }
    const tones = [...new Set(marks.spots.map((s) => s.tone))].join("+");
    this.summary = [
      marks.spots.length ? `spots:${tones}` : "",
      marks.cone ? "cone" : "",
      marks.reads.length ? `reads:${marks.reads.length}` : "",
      marks.callouts.length ? `callouts:${marks.callouts.map((k) => k.text).join("/")}` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  /** Moves what follows a player and re-aims what follows his eyes. Runs every frame a moment of the play changes. */
  private place(marks: StepMarks, c: MarkCtx) {
    for (const s of this.spots) {
      const p = c.at(s.id);
      s.mesh.visible = !!p && c.hidden !== s.id;
      if (p) s.mesh.position.set(p.x, GROUND.spot, p.y);
    }
    for (const k of this.callouts) {
      const p = c.at(k.id);
      k.sprite.visible = !!p && c.hidden !== k.id;
      if (p) {
        k.sprite.position.x = p.x;
        k.sprite.position.z = p.y;
      }
    }
    for (const b of this.badges) {
      const on = !!c.eyes && c.eyes.read === b.n;
      const mat = b.sprite.material as THREE.SpriteMaterial;
      const want = badgeTexture(b.n, on);
      if (mat.map !== want) mat.map = want;
      b.sprite.userData.size = on ? [1.45, 1.45] : [1.2, 1.2];
    }
    if (this.cone) {
      const dist = c.qb && c.eyes ? coneFrom({ x: c.qb.x, y: c.qb.y }, { x: c.eyes.at.x, y: c.eyes.at.y }) : null;
      const show = !!marks.cone && !!c.qb && !!dist && dist.dist > 1.4;
      for (const m of [this.cone.fill, this.cone.core, this.cone.a, this.cone.b]) m.visible = show;
      if (show && c.qb && dist) {
        const L = dist.length;
        setFan(this.cone.fill.geometry, c.qb, dist.angle, L, CONE.half, GROUND.cone);
        setFan(this.cone.core.geometry, c.qb, dist.angle, L, CONE.half * 0.42, GROUND.cone + 0.004);
        setEdge(this.cone.a.geometry, c.qb, dist.angle, L, CONE.half, -1, 0.14, GROUND.cone + 0.008);
        setEdge(this.cone.b.geometry, c.qb, dist.angle, L, CONE.half, 1, 0.14, GROUND.cone + 0.008);
      }
    }
  }

  /**
   * Badges and callouts hold their size on the screen (`size` is the stage's own
   * fitter), and a callout sits on top of its player's letter chip wherever the
   * chip has grown to.
   */
  fit(size: (o: THREE.Object3D, share: number, lo: number, hi: number) => void, chipOf: (id: string) => THREE.Sprite | undefined) {
    for (const o of this.group.children) {
      const f = o.userData.fit as [number, number, number] | undefined;
      if (f) size(o, f[0], f[1], f[2]);
    }
    for (const k of this.callouts) {
      const chip = chipOf(k.id);
      if (chip) k.sprite.position.y = chip.position.y + chip.scale.y * 0.5 + k.sprite.scale.y * 0.04;
    }
  }
}
