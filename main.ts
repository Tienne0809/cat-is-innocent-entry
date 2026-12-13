// One image: a cat swearing innocence in a witness box, beside an
// evidence-tagged empty fishbowl, with a fish tail still in its mouth.
// Hand-rolled PNG encoder + flat-shape rasterizer. No dependencies.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const W = 1024, H = 1024, SS = 2; // render at 2x, box-downsample for smooth edges
const RW = W * SS, RH = H * SS;
type RGB = [number, number, number];
const buf = new Uint8Array(RW * RH * 3);

function px(x: number, y: number, c: RGB) {
  if (x < 0 || y < 0 || x >= RW || y >= RH) return;
  const i = (y * RW + x) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}
// scan a bounding box (in output coords) and fill where test() holds
function fill(x0: number, y0: number, x1: number, y1: number,
              test: (x: number, y: number) => boolean, c: RGB) {
  const ax = Math.max(0, Math.floor(x0 * SS)), bx = Math.min(RW - 1, Math.ceil(x1 * SS));
  const ay = Math.max(0, Math.floor(y0 * SS)), by = Math.min(RH - 1, Math.ceil(y1 * SS));
  for (let y = ay; y <= by; y++)
    for (let x = ax; x <= bx; x++)
      if (test(x / SS, y / SS)) px(x, y, c);
}
const rect = (x: number, y: number, w: number, h: number, c: RGB) =>
  fill(x, y, x + w, y + h, (X, Y) => X >= x && X < x + w && Y >= y && Y < y + h, c);
const circle = (cx: number, cy: number, r: number, c: RGB) =>
  fill(cx - r, cy - r, cx + r, cy + r, (X, Y) => (X - cx) ** 2 + (Y - cy) ** 2 <= r * r, c);
const ring = (cx: number, cy: number, r: number, t: number, c: RGB) =>
  fill(cx - r - t, cy - r - t, cx + r + t, cy + r + t,
    (X, Y) => Math.abs(Math.hypot(X - cx, Y - cy) - r) <= t / 2, c);
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, rot = 0) {
  const R = Math.max(rx, ry), cos = Math.cos(rot), sin = Math.sin(rot);
  fill(cx - R, cy - R, cx + R, cy + R, (X, Y) => {
    const dx = X - cx, dy = Y - cy;
    const u = dx * cos + dy * sin, v = -dx * sin + dy * cos;
    return (u / rx) ** 2 + (v / ry) ** 2 <= 1;
  }, c);
}
function ellipseRing(cx: number, cy: number, rx: number, ry: number, t: number, c: RGB, rot = 0) {
  // band between outer and inner ellipses (uniform visual thickness)
  const R = Math.max(rx, ry) + t, cos = Math.cos(rot), sin = Math.sin(rot);
  fill(cx - R, cy - R, cx + R, cy + R, (X, Y) => {
    const dx = X - cx, dy = Y - cy;
    const u = dx * cos + dy * sin, v = -dx * sin + dy * cos;
    const outer = (u / (rx + t / 2)) ** 2 + (v / (ry + t / 2)) ** 2 <= 1;
    const inner = (u / Math.max(1, rx - t / 2)) ** 2 + (v / Math.max(1, ry - t / 2)) ** 2 < 1;
    return outer && !inner;
  }, c);
}
function poly(pts: [number, number][], c: RGB) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  fill(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (X, Y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > Y) !== (yj > Y) && X < ((xj - xi) * (Y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }, c);
}
function line(x1: number, y1: number, x2: number, y2: number, t: number, c: RGB) {
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
  fill(Math.min(x1, x2) - t, Math.min(y1, y2) - t, Math.max(x1, x2) + t, Math.max(y1, y2) + t,
    (X, Y) => {
      const s = Math.max(0, Math.min(1, ((X - x1) * dx + (Y - y1) * dy) / len2));
      return Math.hypot(X - (x1 + s * dx), Y - (y1 + s * dy)) <= t / 2;
    }, c);
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number, t: number, c: RGB) {
  fill(cx - r - t, cy - r - t, cx + r + t, cy + r + t, (X, Y) => {
    let a = Math.atan2(Y - cy, X - cx);
    if (a < a0) a += Math.PI * 2;
    return a >= a0 && a <= a1 && Math.abs(Math.hypot(X - cx, Y - cy) - r) <= t / 2;
  }, c);
}

// palette
const INK: RGB = [38, 34, 64], WALL: RGB = [250, 238, 205], SPOT: RGB = [255, 248, 220];
const FLOOR: RGB = [35, 92, 96], FLOOR2: RGB = [28, 74, 80];
const ORANGE: RGB = [244, 141, 44], ORANGE_D: RGB = [205, 100, 24], CREAM: RGB = [255, 240, 214];
const PINK: RGB = [244, 140, 160], GOLD: RGB = [255, 197, 38], GOLD_D: RGB = [214, 150, 10];
const GLASS: RGB = [178, 226, 238], GLASS_D: RGB = [70, 150, 180], WATER: RGB = [64, 170, 205];
const WOOD: RGB = [122, 74, 38], WOOD_D: RGB = [90, 52, 26], WOOD_L: RGB = [160, 104, 56];
const TEAL: RGB = [20, 160, 170], WHITE: RGB = [255, 255, 255], RED: RGB = [214, 48, 49];

// ---- room ----
rect(0, 0, W, H, WALL);
circle(500, 470, 460, SPOT);                       // spotlight
rect(0, 828, W, H - 828, FLOOR);
rect(0, 828, W, 14, FLOOR2);
for (let i = 0; i < 5; i++) line(60 + i * 230, 1024, 200 + i * 230, 842, 5, FLOOR2);

// ---- tail: curls up the left side, clear of the bowl, tip flicking outward ----
const tailPts: [number, number][] = [];
for (let i = 0; i <= 24; i++) {
  const s = i / 24; // quadratic bezier (250,830) -> ctrl (52,720) -> (104,512)
  const x = (1 - s) ** 2 * 250 + 2 * (1 - s) * s * 52 + s * s * 104;
  const y = (1 - s) ** 2 * 830 + 2 * (1 - s) * s * 720 + s * s * 512;
  tailPts.push([x, y]);
}
for (let i = 0; i < tailPts.length - 1; i++)
  line(tailPts[i][0], tailPts[i][1], tailPts[i + 1][0], tailPts[i + 1][1], 62, INK);
for (let i = 0; i < tailPts.length - 1; i++)
  line(tailPts[i][0], tailPts[i][1], tailPts[i + 1][0], tailPts[i + 1][1], 46, ORANGE);
for (const i of [6, 12, 18]) // tail stripes
  line(tailPts[i][0] - 18, tailPts[i][1] - 14, tailPts[i][0] + 18, tailPts[i][1] + 14, 15, ORANGE_D);

// ---- cat body ----
ellipse(385, 725, 218, 252, INK);
ellipse(385, 725, 202, 236, ORANGE);
ellipse(385, 772, 128, 168, CREAM);                // belly

// raised oath paw (left, high beside the head)
line(255, 645, 168, 452, 84, INK);
line(255, 645, 168, 452, 64, ORANGE);
ellipse(162, 425, 56, 66, INK);
ellipse(162, 425, 44, 54, CREAM);
line(140, 392, 140, 420, 7, INK); line(164, 386, 164, 416, 7, INK); line(188, 394, 188, 420, 7, INK);
ellipse(162, 448, 20, 15, PINK);                   // paw pad

// other paw pressed to chest (the sincere one)
line(512, 632, 466, 706, 80, INK);
line(512, 632, 466, 706, 60, ORANGE);
ellipse(460, 718, 52, 44, INK);
ellipse(460, 718, 40, 33, CREAM);
line(442, 700, 442, 724, 6, INK); line(466, 696, 466, 722, 6, INK);

// ---- ears + head ----
poly([[242, 306], [198, 104], [374, 204]], INK);
poly([[528, 306], [572, 104], [396, 204]], INK);
poly([[254, 286], [220, 132], [354, 214]], ORANGE);
poly([[516, 286], [550, 132], [416, 214]], ORANGE);
poly([[264, 260], [242, 162], [326, 220]], PINK);
poly([[506, 260], [528, 162], [444, 220]], PINK);
circle(385, 392, 198, INK);
circle(385, 392, 183, ORANGE);
// forehead stripes
line(330, 232, 322, 282, 17, ORANGE_D);
line(385, 222, 385, 276, 17, ORANGE_D);
line(440, 232, 448, 282, 17, ORANGE_D);
// cheek stripes
line(222, 420, 272, 432, 14, ORANGE_D);
line(548, 420, 498, 432, 14, ORANGE_D);

// muzzle
ellipse(385, 492, 118, 82, CREAM);
// eyes: wide, pupils slid toward the bowl (guilty side-glance)
ellipse(312, 392, 46, 58, INK); ellipse(458, 392, 46, 58, INK);
ellipse(312, 392, 40, 52, WHITE); ellipse(458, 392, 40, 52, WHITE);
circle(330, 400, 21, INK); circle(476, 400, 21, INK);
circle(337, 392, 7, WHITE); circle(483, 392, 7, WHITE);
// raised innocent brows
arc(312, 352, 52, Math.PI * 1.15, Math.PI * 1.85, 11, INK);
arc(458, 352, 52, Math.PI * 1.15, Math.PI * 1.85, 11, INK);
// nose + small prim mouth
poly([[362, 462], [408, 462], [385, 490]], PINK);
arc(362, 492, 26, Math.PI * 0.05, Math.PI * 0.95, 8, INK);
arc(408, 492, 26, Math.PI * 0.05, Math.PI * 0.95, 8, INK);
// whiskers
line(268, 478, 168, 458, 6, INK); line(268, 502, 172, 508, 6, INK);
line(502, 478, 566, 462, 6, INK); line(502, 502, 562, 506, 6, INK);

// THE GIVEAWAY: a forked fish tail still sticking out of the mouth,
// pointing straight at the empty bowl. Tall forked silhouette = reads at thumbnail.
line(424, 520, 486, 532, 34, INK);
line(424, 520, 486, 532, 20, TEAL);
// concave leading edges so the fin flares like a tail, not an arrowhead
poly([[472, 508], [508, 486], [548, 442], [596, 424], [572, 492], [538, 532],
      [572, 572], [596, 640], [548, 622], [508, 578], [472, 556]], INK);
poly([[480, 516], [512, 496], [548, 456], [580, 442], [558, 498], [532, 532],
      [558, 566], [580, 622], [548, 608], [512, 568], [480, 548]], TEAL);
line(516, 532, 562, 472, 6, INK); // fin rays
line(516, 532, 562, 592, 6, INK);

// ---- halo, slightly askew ----
ellipseRing(392, 140, 132, 34, 30, GOLD_D, -0.18);
ellipseRing(392, 136, 132, 34, 19, GOLD, -0.18);

// ---- the evidence: huge EMPTY fishbowl ----
const BX = 782, BY = 612, BR = 178;
// puddle first
ellipse(BX, 846, 178, 34, WATER);
ellipse(BX - 132, 868, 54, 15, WATER);
ellipse(BX + 150, 864, 48, 14, WATER);
// glass body: circle clipped flat at the rim
fill(BX - BR, BY - BR, BX + BR, BY + BR,
  (X, Y) => (X - BX) ** 2 + (Y - BY) ** 2 <= BR * BR && Y >= BY - 118, GLASS);
arc(BX, BY, BR, -0.73, 3.87, 13, INK); // outline from rim-right, under, to rim-left
// leftover water sloshing at the bottom
fill(BX - BR, BY, BX + BR, BY + BR,
  (X, Y) => (X - BX) ** 2 + (Y - BY) ** 2 <= (BR - 16) ** 2 && Y >= BY + 104, WATER);
// glass shine
arc(BX - 12, BY - 6, BR - 42, Math.PI * 0.95, Math.PI * 1.3, 20, WHITE);
// crack
line(BX + 78, BY - 96, BX + 52, BY - 34, 7, GLASS_D);
line(BX + 52, BY - 34, BX + 92, BY + 6, 7, GLASS_D);
line(BX + 92, BY + 6, BX + 66, BY + 62, 7, GLASS_D);
// rim: empty opening, dark inside so "no fish" reads instantly
ellipse(BX, BY - 118, 150, 42, INK);
ellipse(BX, BY - 118, 138, 33, [38, 84, 104]);
ellipse(BX, BY - 112, 104, 20, [24, 58, 76]);
// one lone bubble escaping
ring(BX - 66, BY - 196, 24, 8, GLASS_D);
circle(BX - 74, BY - 204, 6, WHITE);
ring(BX + 30, BY - 248, 15, 7, GLASS_D);
// evidence tag tied to the rim: yellow disc, red border, paw print
line(BX - 128, BY - 96, BX - 152, BY + 34, 7, INK);
circle(BX - 156, BY + 82, 54, INK);
circle(BX - 156, BY + 82, 46, GOLD);
ring(BX - 156, BY + 82, 38, 7, RED);
ellipse(BX - 156, BY + 96, 17, 13, INK);
circle(BX - 176, BY + 74, 8, INK); circle(BX - 164, BY + 64, 8, INK);
circle(BX - 148, BY + 64, 8, INK); circle(BX - 136, BY + 74, 8, INK);
// wet pawprints leading from bowl to witness box
for (const [x, y, s] of [[676, 916, 1], [770, 950, 0.85], [884, 922, 0.8]] as const) {
  ellipse(x, y, 20 * s, 15 * s, WATER);
  circle(x - 20 * s, y - 16 * s, 7 * s, WATER);
  circle(x, y - 22 * s, 7 * s, WATER);
  circle(x + 20 * s, y - 16 * s, 7 * s, WATER);
}

// ---- witness box front (cat behind it, sworn in) ----
rect(96, 806, 512, 218, WOOD);
for (let i = 0; i < 6; i++) rect(128 + i * 82, 848, 44, 176, WOOD_D);
rect(76, 782, 552, 44, WOOD_L);                    // top rail
rect(76, 782, 552, 10, WOOD_D);
rect(96, 1006, 512, 18, WOOD_D);
// name plate on the box: plain brass plate (no caption needed)
rect(282, 902, 140, 40, GOLD);
line(282, 902, 422, 902, 6, GOLD_D); line(282, 942, 422, 942, 6, GOLD_D);
circle(352, 922, 11, GOLD_D);

// ---- downsample + PNG encode ----
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0; // filter: none
  for (let x = 0; x < W; x++) {
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let dy = 0; dy < SS; dy++)
        for (let dx = 0; dx < SS; dx++)
          sum += buf[((y * SS + dy) * RW + x * SS + dx) * 3 + ch];
      raw[y * (1 + W * 3) + 1 + x * 3 + ch] = Math.round(sum / (SS * SS));
    }
  }
}
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(b: Buffer): number {
  let c = -1;
  for (let i = 0; i < b.length; i++) c = (c >>> 8) ^ crcTable[(c ^ b[i]) & 0xff];
  return (c ^ -1) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
let out = "/output/entry.png";
try { mkdirSync("/output", { recursive: true }); }
catch { out = "entry.png"; }
try { writeFileSync(out, png); }
catch { out = "entry.png"; writeFileSync(out, png); }
console.log(`wrote ${out} ${png.length} bytes ${W}x${H}`);
