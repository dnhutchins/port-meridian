// Port Meridian: the home-screen icons (v22.1). The game's ◆ brandmark, cyan with a magenta edge and a soft glow on
// the night's near-black, drawn in code (no image library) and written as PNGs into apps/client/public/icons/.
//   node dev-tools/make-icons.mjs
// Sizes: 180 (Apple's touch icon), 192 and 512 (the manifest), and a 512 "maskable" one whose mark sits inside the
// middle 80% (Android crops these to its own shape).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = new URL('../apps/client/public/icons/', import.meta.url);
const BG = [5, 7, 15], CYAN = [25, 243, 255], BLUE = [138, 180, 255], MAG = [255, 43, 214];

// CRC-32 for the PNG chunks
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const t = Buffer.from(type), len = Buffer.alloc(4), c = Buffer.alloc(4);
  len.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, c]);
}
function png(size, rgb) {
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;   // 8-bit RGB
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 3 + 1)] = 0; rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// the colour at (u, v) in -1..1, the mark's half-diagonal r: a diamond (|u| + |v| < r) filled cyan to blue, edged
// magenta, with a glow round it and a faint grid line across the background (the fight's grid, the city's streets)
function shade(u, v, r) {
  const d = Math.abs(u) + Math.abs(v);
  let c = BG.slice();
  if (Math.abs(((u + 1) * 4) % 1 - .5) > .485 || Math.abs(((v + 1) * 4) % 1 - .5) > .485) c = mix(c, [40, 60, 90], .35);
  const glow = Math.max(0, 1 - Math.max(0, d - r) / (r * .55)); c = mix(c, CYAN, .28 * glow * glow);
  const edge = r * .09;
  if (d < r) c = d > r - edge ? MAG : mix(CYAN, BLUE, Math.min(1, Math.max(0, (v + r) / (2 * r))));
  // the inner facet: a darker diamond, as the HUD's ◆ shows
  if (d < r * .42) c = mix(c, BG, .55);
  return c;
}
function icon(size, r) {
  const rgb = Buffer.alloc(size * size * 3), S = 4;   // 4x4 samples a pixel
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let acc = [0, 0, 0];
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const u = ((x + (i + .5) / S) / size) * 2 - 1, v = ((y + (j + .5) / S) / size) * 2 - 1, c = shade(u, v, r); acc = acc.map((a, k) => a + c[k]); }
    const o = (y * size + x) * 3; for (let k = 0; k < 3; k++) rgb[o + k] = Math.round(acc[k] / (S * S));
  }
  return png(size, rgb);
}

mkdirSync(OUT, { recursive: true });
for (const [name, size, r] of [['icon-180', 180, .62], ['icon-192', 192, .62], ['icon-512', 512, .62], ['icon-maskable-512', 512, .5]]) {
  const b = icon(size, r); writeFileSync(new URL(`${name}.png`, OUT), b); console.log(`${name}.png ${size}x${size} ${b.length} bytes`);
}
