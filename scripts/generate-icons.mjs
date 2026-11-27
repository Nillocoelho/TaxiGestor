// Draws the app icons (no external tools needed): `node scripts/generate-icons.mjs`
// A front-view car with a taxi roof sign, in the app's green and white.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const GREEN = [0x17, 0x80, 0x4a];
const WHITE = [0xff, 0xff, 0xff];
const DARK = [0x26, 0x2b, 0x2f];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const rrect = (x0, y0, x1, y1, r) => (x, y) => {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const poly = (pts) => (x, y) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

// Car in a 0..1 unit box, centred.
function carLayers(fg, cut, accent) {
  return [
    { shape: rrect(0.40, 0.12, 0.60, 0.21, 0.025), color: accent },                 // taxi sign
    { shape: poly([[0.27, 0.46], [0.33, 0.25], [0.67, 0.25], [0.73, 0.46]]), color: fg }, // cabin
    { shape: rrect(0.16, 0.42, 0.84, 0.72, 0.07), color: fg },                     // body
    { shape: rrect(0.20, 0.66, 0.34, 0.84, 0.04), color: fg },                     // left wheel
    { shape: rrect(0.66, 0.66, 0.80, 0.84, 0.04), color: fg },                     // right wheel
    { shape: poly([[0.33, 0.45], [0.37, 0.30], [0.63, 0.30], [0.67, 0.45]]), color: cut }, // windshield
    { shape: circle(0.28, 0.56, 0.055), color: cut },                              // headlights
    { shape: circle(0.72, 0.56, 0.055), color: cut },
    { shape: rrect(0.40, 0.58, 0.60, 0.63, 0.02), color: cut },                    // grille
  ];
}

function render(size, { bg, layers, scale = 1, radius = 0 }) {
  const out = Buffer.alloc(size * size * 4);
  const S = 3;
  const bgShape = radius ? rrect(0, 0, 1, 1, radius) : () => true;
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const u = (px + (sx + 0.5) / S) / size, v = (py + (sy + 0.5) / S) / size;
      let col = bg && bgShape(u, v) ? bg : null;
      const cu = (u - 0.5) / scale + 0.5, cv = (v - 0.5) / scale + 0.5;
      for (const l of layers) if (l.shape(cu, cv)) col = l.color;
      if (col) { r += col[0]; g += col[1]; b += col[2]; a += 255; }
    }
    const n = S * S, i = (py * size + px) * 4;
    const k = a ? n * 255 / a : 0;
    out[i] = Math.round((r / n) * k); out[i + 1] = Math.round((g / n) * k); out[i + 2] = Math.round((b / n) * k); out[i + 3] = Math.round(a / n);
  }
  return png(size, size, out);
}

const dir = 'assets/images/';
const solid = carLayers(WHITE, GREEN, DARK);
writeFileSync(dir + 'icon.png', render(1024, { bg: GREEN, layers: solid, scale: 0.82, radius: 0 }));
writeFileSync(dir + 'favicon.png', render(48, { bg: GREEN, layers: solid, scale: 0.9, radius: 0.2 }));
// Adaptive icon: Android masks it, so keep the car inside the central safe zone.
writeFileSync(dir + 'android-icon-background.png', render(512, { bg: GREEN, layers: [] }));
writeFileSync(dir + 'android-icon-foreground.png', render(1024, { bg: null, layers: carLayers(WHITE, [0x17, 0x80, 0x4a], DARK), scale: 0.6 }));
writeFileSync(dir + 'android-icon-monochrome.png', render(1024, { bg: null, layers: carLayers(WHITE, WHITE, WHITE).filter((_, i) => i < 5), scale: 0.6 }));
writeFileSync(dir + 'splash-icon.png', render(512, { bg: null, layers: carLayers(WHITE, GREEN, DARK), scale: 0.9 }));
console.log('Ícones gerados em', dir);
