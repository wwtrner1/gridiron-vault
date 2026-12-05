import assert from "node:assert/strict";
import { test } from "node:test";
import { findGrass, grassAt, grassMask, hueGap, maskStatus, matte, matteBw, MASK, toHsv } from "../../src/lib/autoMask";
import type { Pixels } from "../../src/lib/autoMask";

/**
 * Auto Mask finds the grass in a frame of film so a drawing can run under the players. The frame
 * here is made by hand: turf with a little noise and a shadow stripe, a white yard line, and four
 * players (red, white, navy, yellow) the mask must leave out.
 */
const W = 200;
const H = 120;

type Box = { x: number; y: number; w: number; h: number };
const PLAYERS: Record<string, { box: Box; rgb: [number, number, number] }> = {
  red: { box: { x: 30, y: 40, w: 14, h: 36 }, rgb: [200, 30, 40] },
  white: { box: { x: 70, y: 40, w: 14, h: 36 }, rgb: [240, 240, 240] },
  navy: { box: { x: 110, y: 40, w: 14, h: 36 }, rgb: [20, 30, 80] },
  yellow: { box: { x: 150, y: 40, w: 14, h: 36 }, rgb: [240, 210, 40] },
};

function frame(opts: { turf?: [number, number, number]; line?: boolean; players?: boolean } = {}): Pixels {
  const { turf = [60, 140, 50], line = true, players = true } = opts;
  const data = new Uint8ClampedArray(W * H * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      // Mow stripes: every other 20 px band is a little darker; noise on every pixel.
      const shade = Math.floor(x / 20) % 2 ? 0.88 : 1;
      data[k] = turf[0] * shade + rnd() * 6;
      data[k + 1] = turf[1] * shade + rnd() * 6;
      data[k + 2] = turf[2] * shade + rnd() * 6;
      data[k + 3] = 255;
      // A white yard line, 2 px tall, across the whole picture.
      if (line && (y === 100 || y === 101)) data[k] = data[k + 1] = data[k + 2] = 245;
    }
  }
  if (players) {
    for (const p of Object.values(PLAYERS)) {
      for (let y = p.box.y; y < p.box.y + p.box.h; y++) {
        for (let x = p.box.x; x < p.box.x + p.box.w; x++) {
          const k = (y * W + x) * 4;
          [data[k], data[k + 1], data[k + 2]] = p.rgb;
        }
      }
    }
  }
  return { data, width: W, height: H };
}

const fraction = (mask: Uint8ClampedArray, mw: number, mh: number, box: Box, inside = true) => {
  // The mask is on the picture's own size here (200 wide is under the working width).
  let on = 0;
  let n = 0;
  const sx = mw / W;
  const sy = mh / H;
  for (let y = Math.floor(box.y * sy); y < Math.ceil((box.y + box.h) * sy); y++) {
    for (let x = Math.floor(box.x * sx); x < Math.ceil((box.x + box.w) * sx); x++) {
      n++;
      if (mask[y * mw + x] > 127) on++;
    }
  }
  return inside ? on / n : 1 - on / n;
};

test("colors read as hue, saturation and value, and hues wrap round the wheel", () => {
  const green = toHsv(60, 140, 50);
  assert.ok(green.h > 105 && green.h < 125, `${green.h}`);
  assert.ok(green.s > 0.6);
  const white = toHsv(255, 255, 255);
  assert.equal(white.s, 0);
  assert.equal(hueGap(350, 10), 20);
  assert.equal(hueGap(10, 350), 20);
  assert.equal(hueGap(120, 120), 0);
});

test("the grass is the strongest green, even with players, a line and mow stripes on it", () => {
  const grass = findGrass(frame());
  assert.ok(grass, "grass found");
  assert.ok(grass!.h > 105 && grass!.h < 130, `hue ${grass!.h}`);
  assert.ok(grass!.s > 0.5);
});

test("a frame with no green in it has no grass, and a bad tap on white paint picks nothing", () => {
  // A gray concrete floor: nothing colored enough to be turf.
  const gray = frame({ turf: [120, 120, 124], line: false, players: false });
  assert.equal(findGrass(gray), null);
  const mask = findGrass(gray);
  assert.match(maskStatus(null, false), /No grass found/);
  assert.equal(mask, null);
  assert.equal(grassAt(frame({ turf: [235, 235, 235], players: false }), 0.5, 0.5), null);
});

test("blue turf is found by tapping it", () => {
  const blue = frame({ turf: [30, 80, 200], line: false, players: false });
  assert.equal(findGrass(blue), null, "the automatic search looks for green");
  const tapped = grassAt(blue, 0.5, 0.3);
  assert.ok(tapped && tapped.h > 205 && tapped.h < 235, `${tapped?.h}`);
  const m = grassMask(blue, tapped!);
  assert.ok(m.share > 0.95, `${m.share}`);
});

test("the mask keeps the turf and leaves out every player, whatever the jersey", () => {
  const img = frame();
  const grass = findGrass(img)!;
  const m = grassMask(img, grass, MASK.looseness.start);
  // The turf away from the players and the line is grass.
  assert.ok(fraction(m.mask, m.width, m.height, { x: 0, y: 0, w: W, h: 30 }) > 0.97);
  // The red, white and navy players are not grass.
  for (const who of ["red", "white", "navy"]) {
    const inner = { x: PLAYERS[who].box.x + 3, y: PLAYERS[who].box.y + 3, w: 8, h: 30 };
    assert.ok(fraction(m.mask, m.width, m.height, inner, false) > 0.95, `${who} stays out of the mask`);
  }
  // A yellow jersey is a hue away from the grass at the standard looseness.
  const y = PLAYERS.yellow.box;
  assert.ok(fraction(m.mask, m.width, m.height, { x: y.x + 3, y: y.y + 3, w: 8, h: 30 }, false) > 0.9, "yellow stays out");
  // The share is the turf's share of the picture: most of it, not all.
  assert.ok(m.share > 0.8 && m.share < 0.99, `${m.share}`);
});

test("a white yard line does not cut the grass in two", () => {
  const img = frame();
  const m = grassMask(img, findGrass(img)!);
  // The two lines of pixels the yard line is made of are closed over, edge to edge.
  const on = fraction(m.mask, m.width, m.height, { x: 5, y: 99, w: W - 10, h: 4 });
  assert.ok(on > 0.9, `closed ${on}`);
});

test("looseness never takes grass away: a looser mask holds at least what a tighter one did", () => {
  const img = frame();
  const grass = findGrass(img)!;
  const shares = [0, 25, 50, 75, 100].map((l) => grassMask(img, grass, l).share);
  for (let i = 1; i < shares.length; i++) assert.ok(shares[i] >= shares[i - 1] - 0.001, shares.join(", "));
  // The tightest still finds the turf.
  assert.ok(shares[0] > 0.6, `${shares[0]}`);
});

test("a green-uniformed player can't be told from the grass, and the status says what was found", () => {
  const img = frame({ players: false });
  // Paint one player in the grass's own color.
  for (let y = 40; y < 76; y++) for (let x = 30; x < 44; x++) [img.data[(y * W + x) * 4], img.data[(y * W + x) * 4 + 1], img.data[(y * W + x) * 4 + 2]] = [60, 140, 50];
  const m = grassMask(img, findGrass(img)!);
  assert.ok(fraction(m.mask, m.width, m.height, { x: 32, y: 42, w: 10, h: 30 }) > 0.95);
  assert.match(maskStatus(m, false), /^Grass found: \d+% of the picture/);
  assert.match(maskStatus(m, true), /^Grass picked/);
  assert.match(maskStatus({ ...m, share: 0.02 }, false), /Only 2% of this picture/);
});

test("a big frame is worked out at the working width and the mask comes back that size", () => {
  const big: Pixels = { data: new Uint8ClampedArray(1280 * 720 * 4).fill(0), width: 1280, height: 720 };
  for (let i = 0; i < 1280 * 720; i++) [big.data[i * 4], big.data[i * 4 + 1], big.data[i * 4 + 2], big.data[i * 4 + 3]] = [60, 140, 50, 255];
  const grass = findGrass(big)!;
  const m = grassMask(big, grass);
  assert.equal(m.width, MASK.workWidth);
  assert.equal(m.height, 360);
  assert.ok(m.share > 0.99);
});

test("the matte is white where there is grass, and the black and white view is opaque", () => {
  const img = frame();
  const m = grassMask(img, findGrass(img)!);
  const rgba = matte(m, [0, 229, 255], 0.5);
  assert.equal(rgba.length, m.width * m.height * 4);
  const on = m.mask.findIndex((v) => v === 255);
  assert.deepEqual([...rgba.slice(on * 4, on * 4 + 4)], [0, 229, 255, 128]);
  const bw = matteBw(m);
  assert.equal(bw[on * 4 + 3], 255);
  assert.equal(bw[on * 4], 255);
});
