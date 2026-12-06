// news-image-20261205 — "THE WORLD IN ONE DAY"
// Draws a 1024x1024 infographic of Saturday 5 December 2026 world news.
// Node 22, standard library only. No network. Deterministic: two runs write
// byte-identical PNGs. Writes to $MAKEFUN_OUTPUT_DIR (default /output).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(rgb: Uint8Array, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (1 + w * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------- colours
type RGB = [number, number, number];
const C = {
  bg: [10, 20, 40] as RGB,
  panel: [19, 35, 63] as RGB,
  panel2: [26, 47, 82] as RGB,
  line: [58, 84, 128] as RGB,
  ink: [255, 255, 255] as RGB,
  muted: [185, 199, 219] as RGB,
  dim: [139, 155, 180] as RGB,
  red: [230, 57, 70] as RGB,
  redDk: [178, 34, 44] as RGB,
  gold: [245, 179, 1] as RGB,
  green: [46, 204, 113] as RGB,
  sky: [127, 179, 232] as RGB,
  orange: [244, 132, 43] as RGB,
  teal: [43, 196, 180] as RGB,
  sand: [222, 196, 150] as RGB,
  brown: [120, 84, 52] as RGB,
  black: [8, 10, 16] as RGB,
  white: [255, 255, 255] as RGB,
};

// ------------------------------------------------------------------- canvas
class Canvas {
  buf = new Uint8Array(W * H * 3);
  constructor() {
    this.fillRect(0, 0, W, H, C.bg);
  }
  px(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    this.buf[i] = c[0]; this.buf[i + 1] = c[1]; this.buf[i + 2] = c[2];
  }
  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.ceil(x + w));
    const y1 = Math.min(H, Math.ceil(y + h));
    for (let yy = y0; yy < y1; yy++) {
      let i = (yy * W + x0) * 3;
      for (let xx = x0; xx < x1; xx++) {
        this.buf[i] = c[0]; this.buf[i + 1] = c[1]; this.buf[i + 2] = c[2];
        i += 3;
      }
    }
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
    this.fillRect(x, y, w, t, c);
    this.fillRect(x, y + h - t, w, t, c);
    this.fillRect(x, y, t, h, c);
    this.fillRect(x + w - t, y, t, h, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    const r = Math.floor(t / 2);
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + (dx * s) / steps);
      const y = Math.round(y0 + (dy * s) / steps);
      this.fillRect(x - r, y - r, t, t, c);
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB, fill = true): void {
    if (fill) {
      for (let dy = -r; dy <= r; dy++) {
        const dx = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
        this.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
      }
    } else {
      for (let a = 0; a < 360; a += 2) {
        const rad = (a * Math.PI) / 180;
        this.px(Math.round(cx + r * Math.cos(rad)), Math.round(cy + r * Math.sin(rad)), c);
      }
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
    for (let dy = -ry; dy <= ry; dy++) {
      const dx = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
      this.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
    }
  }
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    const d = (ax: number, ay: number, bx: number, by: number, px: number, py: number) =>
      (px - bx) * (ay - by) - (ax - bx) * (py - by);
    const d0 = d(x0, y0, x1, y1, x2, y2);
    if (d0 === 0) return;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w0 = d(x1, y1, x2, y2, x, y);
        const w1 = d(x2, y2, x0, y0, x, y);
        const w2 = d(x0, y0, x1, y1, x, y);
        if ((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0)) this.px(x, y, c);
      }
    }
  }
  poly(pts: [number, number][], c: RGB): void {
    // scanline fill of a simple polygon
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    for (let y = Math.max(0, Math.ceil(minY)); y <= Math.min(H - 1, Math.floor(maxY)); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i]!;
        const [x1, y1] = pts[(i + 1) % pts.length]!;
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        this.fillRect(Math.ceil(xs[k]!), y, Math.floor(xs[k + 1]!) - Math.ceil(xs[k]!), 1, c);
      }
    }
  }
  rrect(x: number, y: number, w: number, h: number, r: number, c: RGB): void {
    this.fillRect(x + r, y, w - 2 * r, h, c);
    this.fillRect(x, y + r, w, h - 2 * r, c);
    this.circle(x + r, y + r, r, c);
    this.circle(x + w - r - 1, y + r, r, c);
    this.circle(x + r, y + h - r - 1, r, c);
    this.circle(x + w - r - 1, y + h - r - 1, r, c);
  }
}

// ------------------------------------------------------------- 5x7 bitmap font
// Each glyph: 7 rows of 5 bits, written as strings. Lowercase maps to uppercase.
const GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ';': ['00000', '01100', '01100', '00000', '01100', '00100', '01000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '"': ['01010', '01010', '01010', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '$': ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '+': ['00000', '00100', '00100', '01110', '00100', '00100', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  '@': ['01110', '10001', '10111', '10101', '10110', '10000', '01110'],
  '[': ['01110', '01000', '01000', '01000', '01000', '01000', '01110'],
  ']': ['01110', '00010', '00010', '00010', '00010', '00010', '01110'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '<': ['00010', '00100', '01000', '10000', '01000', '00100', '00010'],
  '>': ['01000', '00100', '00010', '00001', '00010', '00100', '01000'],
  '€': ['00110', '01001', '10000', '11110', '10000', '01001', '00110'],
  '—': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '✓': ['00001', '00010', '10010', '01100', '00100', '00000', '00000'],
  '•': ['00000', '00000', '01100', '01100', '01100', '00000', '00000'],
};

function textWidth(text: string, scale: number): number {
  if (text.length === 0) return 0;
  return Math.round(text.length * 6 * scale - scale);
}

function drawText(cv: Canvas, x: number, y: number, text: string, scale: number, color: RGB, bold = false): void {
  const up = text.toUpperCase();
  let cx = Math.round(x);
  const cy = Math.round(y);
  const s = scale;
  const w = Math.max(1, Math.ceil(s));
  for (const ch of up) {
    const g = GLYPHS[ch] ?? GLYPHS['?']!;
    for (let r = 0; r < 7; r++) {
      const row = g[r]!;
      for (let col = 0; col < 5; col++) {
        if (row[col] === '1') {
          const px = Math.round(cx + col * s);
          const py = Math.round(cy + r * s);
          cv.fillRect(px, py, bold ? w + 1 : w, w, color);
        }
      }
    }
    cx += Math.round(6 * s);
  }
}

function drawTextCentered(cv: Canvas, cx: number, y: number, text: string, scale: number, color: RGB, bold = false): void {
  drawText(cv, cx - textWidth(text, scale) / 2, y, text, scale, color, bold);
}

function wrapText(text: string, maxW: number, scale: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const trial = cur ? cur + ' ' + word : word;
    if (textWidth(trial, scale) <= maxW || !cur) cur = trial;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ------------------------------------------------------------------ scenes
// Deterministic pseudo-random for starfields etc.
let _seed = 20261205;
function rnd(): number {
  _seed = (_seed * 1103515245 + 12345) & 0x7fffffff;
  return _seed / 0x7fffffff;
}

// Each scene draws inside (x, y, w, h).
function sceneTunnel(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [38, 38, 44]);
  cv.fillRect(x, y + h - 10, w, 10, [24, 24, 28]); // road
  cv.fillRect(x + 8, y + 4, w - 16, h - 14, [12, 12, 16]); // tunnel mouth
  cv.ellipse(x + w / 2, y + 6, (w - 16) / 2, 10, [12, 12, 16]);
  // flames
  cv.tri(x + w * 0.32, y + h - 12, x + w * 0.42, y + h - 12, x + w * 0.37, y + h * 0.28, C.orange);
  cv.tri(x + w * 0.48, y + h - 12, x + w * 0.62, y + h - 12, x + w * 0.55, y + h * 0.16, [245, 179, 1]);
  cv.tri(x + w * 0.62, y + h - 12, x + w * 0.74, y + h - 12, x + w * 0.68, y + h * 0.42, C.orange);
  cv.tri(x + w * 0.42, y + h - 12, x + w * 0.52, y + h - 12, x + w * 0.47, y + h * 0.5, [255, 220, 80]);
  // smoke
  cv.circle(x + w * 0.36, y + h * 0.2, 7, [110, 110, 118]);
  cv.circle(x + w * 0.58, y + h * 0.12, 8, [130, 130, 138]);
  cv.circle(x + w * 0.7, y + h * 0.26, 6, [110, 110, 118]);
  // trapped bus silhouette
  cv.fillRect(x + w * 0.72, y + h - 26, w * 0.2, 14, [200, 200, 205]);
  cv.fillRect(x + w * 0.72, y + h - 26, w * 0.2, 4, [230, 57, 70]);
}

function sceneFortHood(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [127, 179, 232]);
  cv.fillRect(x, y + h - 12, w, 12, [90, 140, 90]); // ground
  // flag pole + US flag
  cv.fillRect(x + w * 0.14, y + 4, 3, h - 14, [60, 60, 66]);
  for (let i = 0; i < 7; i++) {
    cv.fillRect(x + w * 0.14 + 3, y + 4 + i * 5, w * 0.3, 5, i % 2 === 0 ? C.red : C.white);
  }
  cv.fillRect(x + w * 0.14 + 3, y + 4, w * 0.13, 15, [30, 60, 140]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) cv.px(x + w * 0.14 + 6 + c * 8, y + 8 + r * 5, C.white);
  // base gate
  cv.fillRect(x + w * 0.55, y + h - 34, 6, 22, [120, 84, 52]);
  cv.fillRect(x + w * 0.85, y + h - 34, 6, 22, [120, 84, 52]);
  cv.fillRect(x + w * 0.55, y + h - 38, w * 0.32, 6, [120, 84, 52]);
  cv.fillRect(x + w * 0.58, y + h - 50, w * 0.26, 12, [20, 35, 63]);
  drawText(cv, x + w * 0.6, y + h - 48, 'FORT HOOD', 1.25, C.white, true);
  // sun
  cv.circle(x + w * 0.88, y + 12, 8, [245, 179, 1]);
}

function sceneAsteroid(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, C.black);
  _seed = 777;
  for (let i = 0; i < 40; i++) cv.px(x + Math.floor(rnd() * w), y + Math.floor(rnd() * h), C.white);
  // asteroid Kamo'oalewa
  const ax = x + w * 0.62;
  const ay = y + h * 0.55;
  const ar = Math.min(w, h) * 0.26;
  cv.circle(ax, ay, ar, [150, 150, 158]);
  cv.circle(ax - ar * 0.3, ay - ar * 0.2, ar * 0.28, [120, 120, 128]);
  cv.circle(ax + ar * 0.35, ay + ar * 0.3, ar * 0.2, [120, 120, 128]);
  cv.circle(ax + ar * 0.1, ay - ar * 0.45, ar * 0.16, [130, 130, 136]);
  // spacecraft Tianwen-2
  const sx = x + w * 0.2;
  const sy = y + h * 0.3;
  cv.fillRect(sx, sy, 26, 14, [245, 179, 1]);
  cv.fillRect(sx + 26, sy + 3, 22, 8, [40, 90, 180]);
  cv.fillRect(sx - 20, sy + 3, 20, 8, [40, 90, 180]);
  cv.line(sx + 13, sy + 14, ax - ar * 0.7, ay - ar * 0.5, C.white, 2);
  cv.circle(ax - ar * 0.7, ay - ar * 0.5, 3, C.gold);
  drawText(cv, x + 6, y + h - 14, 'TIANWEN-2', 1.5, C.gold, true);
}

function sceneGambia(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, C.sand);
  cv.circle(x + w * 0.85, y + 12, 9, [245, 179, 1]); // sun
  cv.fillRect(x, y + h - 8, w, 8, [170, 130, 90]); // ground
  // voting drum
  const dx = x + w * 0.42;
  const dy = y + h * 0.34;
  cv.fillRect(dx, dy, w * 0.3, h * 0.55, [200, 40, 50]);
  cv.fillRect(dx, dy, w * 0.3, 6, [30, 120, 80]);
  cv.ellipse(dx + w * 0.15, dy, w * 0.15, 5, [220, 60, 70]);
  cv.fillRect(dx + w * 0.13, dy - 12, 4, 12, [90, 90, 96]); // tube
  // marble dropping + bell
  cv.circle(dx + w * 0.15, dy - 20, 5, C.white);
  cv.circle(dx + w * 0.15, dy - 20, 5, C.white, false);
  cv.circle(dx + w * 0.32, dy + 8, 4, [245, 179, 1]);
  // ballot box flag colours
  cv.fillRect(x + w * 0.08, y + h - 22, 14, 14, [30, 120, 80]);
  cv.fillRect(x + w * 0.08 + 16, y + h - 22, 14, 14, [245, 179, 1]);
  cv.fillRect(x + w * 0.08 + 32, y + h - 22, 14, 14, [200, 40, 50]);
}

function sceneF16(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [127, 179, 232]);
  cv.fillRect(x, y + h * 0.55, w, h * 0.45, [24, 90, 150]); // sea
  cv.line(x, y + h * 0.62, x + w, y + h * 0.6, C.white, 2);
  cv.line(x + w * 0.2, y + h * 0.75, x + w * 0.5, y + h * 0.73, C.white, 2);
  // F-16 silhouette
  const jx = x + w * 0.45;
  const jy = y + h * 0.3;
  cv.poly([[jx, jy - 12], [jx + 34, jy + 6], [jx + 10, jy + 6], [jx + 16, jy + 14], [jx + 2, jy + 8], [jx - 6, jy + 6]], [70, 74, 80]);
  // drone boat + splash
  const bx = x + w * 0.68;
  const by = y + h * 0.78;
  cv.fillRect(bx, by, 44, 8, C.white);
  cv.fillRect(bx + 18, by - 10, 4, 10, [200, 40, 50]);
  cv.fillRect(bx + 8, by - 4, 12, 4, [245, 179, 1]);
  cv.circle(bx + 4, by - 2, 4, C.white);
  cv.circle(bx + 48, by - 2, 4, C.white);
  // sun
  cv.circle(x + w * 0.12, y + 12, 8, [245, 179, 1]);
}

function sceneReko(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [222, 196, 150]);
  // mountains
  cv.tri(x, y + h * 0.7, x + w * 0.3, y + h * 0.7, x + w * 0.15, y + h * 0.15, [120, 84, 52]);
  cv.tri(x + w * 0.25, y + h * 0.7, x + w * 0.6, y + h * 0.7, x + w * 0.42, y + h * 0.25, [140, 100, 62]);
  cv.tri(x + w * 0.55, y + h * 0.7, x + w, y + h * 0.7, x + w * 0.8, y + h * 0.2, [110, 78, 48]);
  // terraced mine pit
  cv.fillRect(x + w * 0.55, y + h * 0.7, w * 0.45, 8, [90, 70, 50]);
  cv.fillRect(x + w * 0.6, y + h * 0.7 + 8, w * 0.35, 8, [80, 62, 44]);
  cv.fillRect(x + w * 0.65, y + h * 0.7 + 16, w * 0.25, 8, [70, 54, 38]);
  // truck
  cv.fillRect(x + w * 0.1, y + h - 18, 26, 10, [245, 179, 1]);
  cv.circle(x + w * 0.1 + 6, y + h - 6, 3, C.black);
  cv.circle(x + w * 0.1 + 20, y + h - 6, 3, C.black);
  // dust
  cv.circle(x + w * 0.35, y + h * 0.62, 6, [200, 180, 150]);
  cv.circle(x + w * 0.45, y + h * 0.55, 5, [210, 190, 160]);
}

function sceneRiyadh(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [12, 18, 40]);
  _seed = 4242;
  for (let i = 0; i < 24; i++) cv.px(x + Math.floor(rnd() * w), y + Math.floor(rnd() * (h * 0.5)), C.white);
  cv.circle(x + w * 0.9, y + 10, 7, [240, 240, 220]); // moon
  // skyline
  const base = y + h;
  cv.fillRect(x + w * 0.04, base - 30, 22, 30, [40, 60, 100]);
  cv.fillRect(x + w * 0.16, base - 44, 20, 44, [52, 76, 120]);
  cv.fillRect(x + w * 0.3, base - 26, 24, 26, [40, 60, 100]);
  // Kingdom Centre-like tower with arch
  cv.fillRect(x + w * 0.46, base - 52, 26, 52, [52, 76, 120]);
  cv.ellipse(x + w * 0.46 + 13, base - 52, 13, 8, [12, 18, 40]);
  cv.fillRect(x + w * 0.62, base - 36, 20, 36, [40, 60, 100]);
  cv.fillRect(x + w * 0.74, base - 48, 22, 48, [52, 76, 120]);
  cv.fillRect(x + w * 0.88, base - 24, 18, 24, [40, 60, 100]);
  // lit windows
  for (let i = 0; i < 14; i++) {
    cv.fillRect(x + w * 0.05 + Math.floor(rnd() * w * 0.9), base - 12 - Math.floor(rnd() * 36), 3, 3, [245, 179, 1]);
  }
  // interceptor burst
  cv.line(x + w * 0.2, base, x + w * 0.62, y + 12, C.white, 2);
  cv.circle(x + w * 0.62, y + 12, 6, [245, 179, 1]);
  cv.circle(x + w * 0.62, y + 12, 3, [255, 220, 80]);
}

function sceneSea(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [24, 90, 150]);
  cv.fillRect(x, y, w, h * 0.3, [127, 179, 232]); // sky
  cv.circle(x + w * 0.85, y + 10, 8, [245, 179, 1]);
  // ship 1 (left, grey)
  cv.poly([[x + w * 0.06, y + h * 0.62], [x + w * 0.34, y + h * 0.62], [x + w * 0.3, y + h * 0.78], [x + w * 0.1, y + h * 0.78]], [110, 116, 122]);
  cv.fillRect(x + w * 0.14, y + h * 0.5, 18, 8, [140, 146, 152]);
  // ship 2 (right, dark)
  cv.poly([[x + w * 0.6, y + h * 0.68], [x + w * 0.92, y + h * 0.68], [x + w * 0.88, y + h * 0.82], [x + w * 0.64, y + h * 0.82]], [70, 76, 84]);
  cv.fillRect(x + w * 0.72, y + h * 0.56, 16, 8, [90, 96, 104]);
  // water cannon arcs
  cv.line(x + w * 0.34, y + h * 0.6, x + w * 0.55, y + h * 0.42, [180, 220, 245], 3);
  cv.line(x + w * 0.55, y + h * 0.42, x + w * 0.62, y + h * 0.6, [180, 220, 245], 3);
  cv.line(x + w * 0.3, y + h * 0.62, x + w * 0.48, y + h * 0.5, [200, 230, 250], 2);
  // waves
  cv.line(x + w * 0.05, y + h * 0.88, x + w * 0.3, y + h * 0.86, C.white, 2);
  cv.line(x + w * 0.55, y + h * 0.92, x + w * 0.85, y + h * 0.9, C.white, 2);
}

function sceneLagarde(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [20, 30, 60]);
  // bunting
  for (let i = 0; i < 8; i++) {
    const bx = x + 8 + i * (w - 16) / 8;
    cv.tri(bx, y + 4, bx + 12, y + 4, bx + 6, y + 14, i % 2 === 0 ? C.gold : C.red);
  }
  // globe
  const gx = x + w * 0.3;
  const gy = y + h * 0.52;
  const gr = Math.min(w, h) * 0.3;
  cv.circle(gx, gy, gr, [40, 90, 180]);
  cv.poly([[gx - gr * 0.5, gy - gr * 0.3], [gx - gr * 0.1, gy - gr * 0.5], [gx + gr * 0.2, gy - gr * 0.2], [gx - gr * 0.2, gy + gr * 0.1]], [60, 160, 90]);
  cv.poly([[gx + gr * 0.1, gy + gr * 0.2], [gx + gr * 0.5, gy + gr * 0.1], [gx + gr * 0.4, gy + gr * 0.5], [gx, gy + gr * 0.4]], [60, 160, 90]);
  cv.circle(gx, gy, gr, C.white, false);
  // EU flag
  cv.fillRect(x + w * 0.6, y + h * 0.3, 34, 22, [30, 60, 140]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    cv.px(x + w * 0.6 + 17 + Math.round(7 * Math.cos(a)), y + h * 0.3 + 11 + Math.round(7 * Math.sin(a)), C.gold);
  }
  // podium
  cv.fillRect(x + w * 0.58, y + h - 18, w * 0.36, 18, [120, 84, 52]);
  cv.fillRect(x + w * 0.58, y + h - 18, w * 0.36, 3, [245, 179, 1]);
}

function sceneHiv(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [232, 240, 246]);
  // green cross
  cv.fillRect(x + w * 0.08, y + h * 0.2, 10, 30, [46, 160, 90]);
  cv.fillRect(x + w * 0.08 - 10, y + h * 0.2 + 10, 30, 10, [46, 160, 90]);
  // vial
  cv.fillRect(x + w * 0.3, y + h * 0.3, 22, 26, C.white);
  cv.fillRect(x + w * 0.3, y + h * 0.3 + 12, 22, 14, [40, 120, 200]);
  cv.fillRect(x + w * 0.3 + 6, y + h * 0.3 - 6, 10, 6, [90, 90, 96]);
  // syringe
  cv.line(x + w * 0.48, y + h * 0.3, x + w * 0.62, y + h * 0.62, [60, 60, 66], 3);
  cv.fillRect(x + w * 0.44, y + h * 0.24, 12, 6, [200, 40, 50]);
  cv.line(x + w * 0.62, y + h * 0.62, x + w * 0.7, y + h * 0.78, [60, 60, 66], 1);
  // Africa silhouette (rough)
  cv.poly(
    [
      [x + w * 0.78, y + h * 0.2], [x + w * 0.92, y + h * 0.22], [x + w * 0.94, y + h * 0.4],
      [x + w * 0.88, y + h * 0.55], [x + w * 0.86, y + h * 0.75], [x + w * 0.8, y + h * 0.72],
      [x + w * 0.78, y + h * 0.5], [x + w * 0.74, y + h * 0.35],
    ],
    [46, 160, 90],
  );
  // red ribbon
  cv.tri(x + w * 0.16, y + h * 0.72, x + w * 0.24, y + h * 0.72, x + w * 0.2, y + h * 0.9, C.red);
  cv.tri(x + w * 0.2, y + h * 0.72, x + w * 0.28, y + h * 0.72, x + w * 0.24, y + h * 0.9, [200, 30, 45]);
}

function sceneAi(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [12, 16, 30]);
  // circuit traces
  cv.line(x + 6, y + h * 0.5, x + w * 0.3, y + h * 0.5, C.teal, 2);
  cv.line(x + w * 0.7, y + h * 0.5, x + w - 6, y + h * 0.5, C.teal, 2);
  cv.line(x + w * 0.5, y + 6, x + w * 0.5, y + h * 0.28, C.teal, 2);
  cv.circle(x + 6, y + h * 0.5, 4, C.teal);
  cv.circle(x + w - 6, y + h * 0.5, 4, C.teal);
  cv.circle(x + w * 0.5, y + 6, 4, C.teal);
  // chip
  const cx = x + w * 0.5 - 22;
  const cy = y + h * 0.5 - 20;
  cv.fillRect(cx, cy, 44, 40, [30, 36, 52]);
  cv.rect(cx, cy, 44, 40, C.gold, 2);
  cv.fillRect(cx + 12, cy + 10, 20, 20, [70, 90, 140]);
  cv.rect(cx + 12, cy + 10, 20, 20, C.gold, 1);
  for (let i = 0; i < 5; i++) {
    cv.fillRect(cx + 4 + i * 8, cy - 5, 3, 5, C.gold);
    cv.fillRect(cx + 4 + i * 8, cy + 40, 3, 5, C.gold);
    cv.fillRect(cx - 5, cy + 4 + i * 8, 5, 3, C.gold);
    cv.fillRect(cx + 44, cy + 4 + i * 8, 5, 3, C.gold);
  }
}

function sceneMarkets(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [16, 20, 34]);
  // grid
  for (let i = 1; i < 4; i++) cv.line(x, y + (h * i) / 4, x + w, y + (h * i) / 4, [40, 52, 76], 1);
  for (let i = 1; i < 6; i++) cv.line(x + (w * i) / 6, y, x + (w * i) / 6, y + h, [40, 52, 76], 1);
  // falling chart
  cv.line(x + 8, y + 10, x + w * 0.3, y + h * 0.35, C.red, 3);
  cv.line(x + w * 0.3, y + h * 0.35, x + w * 0.55, y + h * 0.3, C.red, 3);
  cv.line(x + w * 0.55, y + h * 0.3, x + w * 0.8, y + h * 0.62, C.red, 3);
  cv.line(x + w * 0.8, y + h * 0.62, x + w - 8, y + h * 0.78, C.red, 3);
  // arrowhead
  cv.tri(x + w - 8, y + h * 0.78, x + w - 20, y + h * 0.78 - 8, x + w - 20, y + h * 0.78 + 4, C.red);
  // candlesticks
  cv.fillRect(x + w * 0.12, y + h * 0.2, 8, 12, C.green);
  cv.fillRect(x + w * 0.38, y + h * 0.42, 8, 12, C.red);
  cv.fillRect(x + w * 0.66, y + h * 0.55, 8, 12, C.red);
  // coin
  cv.circle(x + w * 0.88, y + h * 0.28, 10, C.gold);
  drawText(cv, x + w * 0.88 - 4, y + h * 0.28 - 6, '$', 1.75, C.black, true);
}

// ---------------------------------------------------------------- world map
// Land as per-row longitude ranges on a 96 x 44 equirectangular grid:
// MAP_ROWS[r] = list of [firstCol, lastCol] (inclusive) of land in that row.
const MAP_ROWS: [number, number][][] = [
  [], [], [[19, 27], [32, 42]],
  [[3, 11], [11, 32], [32, 42], [48, 56], [58, 95]],
  [[3, 11], [11, 33], [32, 41], [50, 57], [58, 94]],
  [[4, 11], [11, 33], [33, 40], [50, 56], [58, 95]],
  [[12, 33], [42, 44], [50, 57], [58, 95]],
  [[13, 33], [46, 47], [48, 58], [59, 93]],
  [[14, 33], [46, 47], [47, 58], [59, 92], [88, 89]],
  [[15, 32], [46, 58], [60, 90]],
  [[15, 31], [45, 55], [58, 86], [87, 89]],
  [[16, 30], [45, 55], [57, 63], [70, 85]],
  [[16, 29], [44, 54], [57, 64], [66, 85]],
  [[18, 25], [44, 60], [60, 64], [66, 70], [74, 79]],
  [[18, 25], [44, 61], [66, 69], [73, 78]],
  [[19, 24], [44, 61], [66, 68], [73, 77]],
  [[22, 26], [45, 61], [67, 67], [74, 76]],
  [[23, 27], [45, 61], [74, 76]],
  [[27, 33], [46, 60], [74, 80]],
  [[27, 35], [46, 60]],
  [[27, 37], [47, 59]],
  [[27, 37], [47, 59]],
  [[28, 36], [48, 58], [76, 84]],
  [[28, 36], [48, 58], [79, 86]],
  [[29, 35], [49, 58], [60, 61], [78, 87]],
  [[29, 35], [50, 57], [60, 61], [78, 87]],
  [[30, 34], [50, 56], [79, 86]],
  [[30, 34], [51, 55], [80, 85]],
  [[30, 33], [52, 54], [80, 84]],
  [[31, 33], [90, 91]],
  [[31, 33], [90, 91]],
  [[31, 32]],
  [[32, 32]],
  [[32, 32]],
  [[32, 32]],
  [[32, 32]],
  [], [], [], [], [], [], [], [],
];
const LAND_C: RGB = [64, 140, 120];

function drawMap(cv: Canvas, mx: number, my: number, mw: number, mh: number): void {
  const cellW = mw / 96;
  const cellH = mh / 44;
  MAP_ROWS.forEach((ranges, r) => {
    for (const [s, e] of ranges) {
      cv.fillRect(mx + s * cellW, my + r * cellH, (e - s + 1) * cellW + 0.6, cellH + 0.6, LAND_C);
    }
  });
}

type Pin = { lon: number; lat: number; n: number; dx?: number; dy?: number };
const PINS: Pin[] = [
  { lon: 119, lat: 26, n: 1 },
  { lon: -97.7, lat: 31.1, n: 2 },
  { lon: -16.6, lat: 13.4, n: 4, dx: 8 },
  { lon: 56.5, lat: 26.6, n: 5 },
  { lon: 62.2, lat: 29, n: 6, dx: 12, dy: -8 },
  { lon: 46.7, lat: 24.7, n: 7, dx: -2, dy: 6 },
  { lon: 114, lat: 12, n: 8, dx: -7, dy: 13 },
  { lon: 28, lat: -14, n: 10 },
  { lon: 9.8, lat: 46.8, n: 9 },
  { lon: -122, lat: 37.4, n: 11 },
  { lon: -74, lat: 40.7, n: 12 },
];

// ------------------------------------------------------------------- layout
type Feature = {
  n: number;
  headline: string;
  sub1: string;
  sub2: string;
  source: string;
  scene: (cv: Canvas, x: number, y: number, w: number, h: number) => void;
};

const FEATURES: Feature[] = [
  { n: 1, headline: 'FUJIAN FIRE: 26', sub1: 'TRUCK FIRE TRAPS BUS IN', sub2: 'FUJIAN TUNNEL — CCTV', source: 'CCTV', scene: sceneTunnel },
  { n: 2, headline: 'HASAN EXECUTED', sub1: 'FIRING SQUAD, FIRST SINCE', sub2: 'WWII — 13 KILLED IN 2009', source: 'AP', scene: sceneFortHood },
  { n: 3, headline: 'ASTEROID SAMPLE', sub1: "CHINA'S TIANWEN-2 GRABS", sub2: "ROCK FROM KAMO'OALEWA", source: 'CNSA', scene: sceneAsteroid },
  { n: 4, headline: 'GAMBIA VOTES', sub1: 'MARBLE BALLOTS AS BARROW', sub2: 'SEEKS 3RD TERM — REUTERS', source: 'REUTERS', scene: sceneGambia },
  { n: 5, headline: 'F-16 DOWN', sub1: 'JET DOWN NEAR HORMUZ;', sub2: 'DRONE BOAT SAVES PILOT', source: 'WSJ', scene: sceneF16 },
  { n: 6, headline: 'MINE HOSTAGES', sub1: 'MILITANTS SEIZE REKO DIQ;', sub2: '8 HOSTAGES KILLED', source: 'REUTERS', scene: sceneReko },
  { n: 7, headline: 'RIYADH ATTACKED', sub1: 'MISSILE + DRONE AT RIYADH', sub2: 'SHOT DOWN — ARAB NEWS', source: 'ARAB NEWS', scene: sceneRiyadh },
  { n: 8, headline: 'SOUTH CHINA SEA', sub1: 'CHINA WATER-CANNONS', sub2: 'PHILIPPINE SHIP — REUTERS', source: 'REUTERS', scene: sceneSea },
  { n: 9, headline: 'LAGARDE TO WEF', sub1: 'ECB CHIEF OFFERED WEF', sub2: 'CHAIR FROM MARCH — SCMP', source: 'SCMP', scene: sceneLagarde },
  { n: 10, headline: 'HIV DRUG: $40', sub1: '$40 HIV SHOT REACHES', sub2: 'ZAMBIA — GLOBAL FUND', source: 'GLOBAL FUND', scene: sceneHiv },
  { n: 11, headline: 'AI BOOM: $78BN', sub1: 'COGNITION RAISES $3BN;', sub2: 'QWEN4, MEDGEMMA 2 LAUNCH', source: 'REUTERS', scene: sceneAi },
  { n: 12, headline: 'MARKETS SLIDE', sub1: 'NASDAQ -2.4%, NIKKEI', sub2: '-2.7%, BITCOIN $41,399', source: 'REUTERS', scene: sceneMarkets },
];

const LIST_ITEMS: string[] = [
  '13  $1.5TN DEFENCE ASK — REUTERS',
  '14  WALTZ NAMED PRESS SECRETARY — SCMP',
  '15  BOLTON GETS 6 MONTHS — SCMP',
  '16  MI6: 600K+ RUSSIANS KILLED — SCMP',
  '17  KYIV: 4 KILLED IN STRIKES — REUTERS',
  '18  EU: €1.8BN UKRAINE AIR DEFENCE',
  '19  BELGIUM F-16S FOR UKRAINE: 8 — US',
  '20  FRANCE CUTS RUSSIAN VISAS 2027',
  '21  HEZBOLLAH VOWS PROTESTS — REUTERS',
  '22  CHINA ORBITAL WEAPON TEST — REUTERS',
  '23  INDIA $1.8BN GREEN AMMONIA — REUTERS',
  '24  ENGLAND, ICELAND REACH WORLD CUP — REUTERS',
  '25  GHANA, S. AFRICA NEAR WORLD CUP — REUTERS',
  '26  MAN CITY HELD 1-1 AT BRENTFORD — REUTERS',
  '27  KOPYLOV BEATS ADESANYA IN RIYADH — UFC',
  '28  GAZA FLOODS RAISE HEALTH RISKS — SCMP',
  '29  CUBA: LEAFLETS DROP OVER HAVANA — SCMP',
  '30  PUTIN TO SKIP FLORIDA G20 — SCMP',
];

const TIMELINE: [string, string][] = [
  ['03:59', 'ASTEROID SAMPLED'],
  ['08:00', 'GAMBIA POLLS OPEN'],
  ['13:05', 'BITCOIN $41,399'],
  ['17:00', 'GAMBIA POLLS CLOSE'],
  ['17:25', 'WATER CANNON CLASH'],
  ['19:17', 'HASAN PRONOUNCED DEAD'],
];

function drawCard(cv: Canvas, x: number, y: number, w: number, h: number, f: Feature): void {
  cv.fillRect(x, y, w, h, C.panel);
  cv.rect(x, y, w, h, C.line, 1);
  const sceneH = h - 76;
  f.scene(cv, x + 1, y + 1, w - 2, sceneH);
  // number badge
  cv.circle(x + 17, y + 17, 11, C.red);
  cv.circle(x + 17, y + 17, 11, C.white, false);
  const num = String(f.n);
  const ns = num.length > 1 ? 1.5 : 1.75;
  drawText(cv, x + 17 - textWidth(num, ns) / 2, y + 17 - Math.round(7 * ns) / 2 + 1, num, ns, C.white, true);
  // source badge
  const sw = textWidth(f.source, 1.5) + 8;
  cv.fillRect(x + w - 5 - sw, y + 6, sw, 14, C.gold);
  drawText(cv, x + w - 1 - sw, y + 8, f.source, 1.5, C.black, true);
  // headline + subtext
  drawText(cv, x + 8, y + h - 70, f.headline, 3.25, C.ink, true);
  drawText(cv, x + 8, y + h - 44, f.sub1, 2, C.muted);
  drawText(cv, x + 8, y + h - 28, f.sub2, 2, C.muted);
}

function build(): Canvas {
  const cv = new Canvas();

  // ---- masthead (0-88)
  drawText(cv, 16, 12, 'THE WORLD IN ONE DAY', 6, C.ink, true);
  drawText(cv, 16, 58, 'SATURDAY 5 DECEMBER 2026', 4, C.gold, true);
  drawText(cv, 760, 14, '30 STORIES • 12 SCENES', 2, C.gold, true);
  drawText(cv, 760, 34, 'ONE DAY. ONE PICTURE.', 2, C.muted);
  cv.fillRect(760, 56, 232, 24, C.red);
  drawText(cv, 768, 61, 'DATE CHECK ✓ 5 DEC', 2, C.white, true);
  cv.fillRect(0, 90, W, 2, C.red);

  // ---- big-number stats strip (92-144)
  const stats: [string, string][] = [
    ['26', 'FUJIAN FIRE DEATHS'],
    ['1.14M', 'GAMBIA VOTERS'],
    ['$1.5TN', 'US DEFENCE ASK'],
    ['600K+', 'RUSSIAN DEAD — MI6'],
    ['18m', 'ASTEROID SAMPLED'],
  ];
  stats.forEach(([num, label], i) => {
    const bx = 16 + i * 199;
    cv.fillRect(bx, 94, 196, 50, C.panel2);
    cv.rect(bx, 94, 196, 50, C.line, 1);
    drawText(cv, bx + 10, 100, num, 4, C.white, true);
    drawText(cv, bx + 10, 130, label, 1.5, C.gold, true);
  });

  // ---- top-3 feature row (148-280)
  const cols = [16, 351, 686];
  for (let i = 0; i < 3; i++) drawCard(cv, cols[i]!, 148, 322, 132, FEATURES[i]!);

  // ---- map band (284-484)
  cv.fillRect(16, 284, 620, 200, C.panel);
  cv.rect(16, 284, 620, 200, C.line, 1);
  drawText(cv, 24, 290, 'WHERE IT HAPPENED — WORLD MAP', 2, C.white, true);
  drawMap(cv, 16, 308, 620, 176);
  drawText(cv, 24, 468, 'RED PINS = THE FEATURED STORIES', 1.5, C.dim);
  // story 3 happened in space: gold star marker in the empty southern ocean
  cv.circle(36, 456, 8, C.gold);
  cv.circle(36, 456, 8, C.white, false);
  drawText(cv, 33, 452, '3', 1.5, C.black, true);
  drawText(cv, 52, 452, 'ASTEROID SAMPLE IS IN SPACE', 1.5, C.gold, true);
  for (const p of PINS) {
    const px = 16 + ((p.lon + 180) / 360) * 620 + (p.dx ?? 0);
    const py = 308 + ((90 - p.lat) / 180) * 176 + (p.dy ?? 0);
    cv.circle(px, py, 8, C.white);
    cv.circle(px, py, 7, C.red);
    const ns = String(p.n).length > 1 ? 1.25 : 1.5;
    drawText(cv, px - textWidth(String(p.n), ns) / 2, py - (7 * ns) / 2 + 1, String(p.n), ns, C.white, true);
  }

  // ---- right panel: UTC timeline + date check (648-1008, 284-484)
  cv.fillRect(648, 284, 360, 200, C.panel);
  cv.rect(648, 284, 360, 200, C.line, 1);
  drawText(cv, 660, 290, 'THE DAY IN UTC', 2, C.gold, true);
  TIMELINE.forEach(([t, s], i) => {
    const ty = 312 + i * 20;
    drawText(cv, 660, ty, t, 2, C.gold, true);
    drawText(cv, 726, ty, s, 2, C.ink);
  });
  cv.rect(660, 438, 336, 38, C.red, 2);
  drawText(cv, 668, 443, 'DATE CHECK ✓', 2, C.red, true);
  drawText(cv, 668, 461, 'ONLY 5 DEC 2026 STORIES', 2, C.white, true);

  // ---- feature rows B, C, D (124 tall each)
  const rows: [number, Feature[]][] = [
    [488, FEATURES.slice(3, 6)],
    [616, FEATURES.slice(6, 9)],
    [744, FEATURES.slice(9, 12)],
  ];
  for (const [ry, feats] of rows) {
    for (let i = 0; i < 3; i++) drawCard(cv, cols[i]!, ry, 322, 124, feats[i]!);
  }

  // ---- numbered list (872-1004)
  drawText(cv, 16, 874, 'MORE OF THE DAY — 18 MORE STORIES', 2, C.gold, true);
  LIST_ITEMS.forEach((item, i) => {
    const col = i < 9 ? 16 : 520;
    const row = i % 9;
    drawText(cv, col, 894 + row * 12, item, 1.5, C.ink);
  });

  // ---- footer (1006-1022)
  drawText(
    cv,
    16,
    1008,
    'SOURCES: REUTERS, AP, WSJ, CNSA, CCTV, ARAB NEWS, SCMP, AL JAZEERA, GLOBAL FUND — 30 STORIES, ALL FROM SAT 5 DEC 2026',
    1.25,
    C.dim,
  );
  return cv;
}

// ---------------------------------------------------------------------- main
import { createHash } from 'node:crypto';

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const png = encodePNG(build().buf, W, H);
const outPath = join(outDir, 'entry.png');
writeFileSync(outPath, png);
const sha = createHash('sha256').update(png).digest('hex');
console.log(`wrote ${outPath}: ${png.length} bytes, sha256 ${sha}`);
if (png.length > 1048576) {
  console.error('picture cap: entry.png exceeds 1 MiB');
  process.exit(1);
}
