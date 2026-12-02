/* Rend l'atlas de textures de blocraft.html en PNG, sans navigateur.
   Usage : node tools/render_atlas.js [fichier.html] [sortie.png] [echelle] [colonnes] */
'use strict';
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');
const { fakeDocument } = require('./fake_canvas');

const htmlPath = process.argv[2] || path.join(__dirname, '..', 'blocraft.html');
const outPath = process.argv[3] || path.join(__dirname, '..', 'atlas_preview.png');
const SCALE = parseInt(process.argv[4] || '6', 10);
const COLS = parseInt(process.argv[5] || '12', 10);
const ONLY = process.argv[6] ? process.argv[6].split(',') : null;

const src = fs.readFileSync(htmlPath, 'utf8');

function grab(re, what) {
  const m = src.match(re);
  if (!m) throw new Error('introuvable : ' + what);
  return m[0];
}
const clampDef = grab(/const clamp = [^\n]+;/, 'clamp');
const mulberryDef = grab(/function mulberry32\(seed\) \{[\s\S]*?\n\}/, 'mulberry32');
const texturesDef = grab(/const TEXTURES = \[[\s\S]*?\n\];/, 'TEXTURES');
const texDef = grab(/const TEX = \{\};\nTEXTURES\.forEach\([^\n]+;/, 'TEX');

const aStart = src.indexOf('function generateTextureAtlas()');
const aEndMark = src.indexOf('return c;\n}', aStart);
if (aStart < 0 || aEndMark < 0) throw new Error('generateTextureAtlas introuvable');
const atlasDef = src.slice(aStart, aEndMark + 'return c;\n}'.length);

const extraDef = grab(/const EXTRA_BLOCKS = \[[\s\S]*?\n\];/, 'EXTRA_BLOCKS');
const pushStart = src.indexOf('/* visage du golem de neige');
const pushEnd = src.indexOf('EXTRA_BLOCKS.forEach', pushStart);
if (pushStart < 0 || pushEnd < 0) throw new Error('TEXTURES.push introuvable');
const pushDefs = src.slice(pushStart, pushEnd);

const moduleSrc = [clampDef, mulberryDef, texturesDef, texDef, extraDef, pushDefs, atlasDef,
  '\nreturn { atlas: generateTextureAtlas(), TEXTURES, TEX };'].join('\n');

const { atlas, TEXTURES } = new Function('document', 'window', moduleSrc)(fakeDocument, {});

// ---- PNG writer ----
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function writePNG(file, width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]));
}

// ---- feuille de contact : tuiles en grille, fond damier pour l'alpha ----
const S = 16;
const names = ONLY || TEXTURES;
const rows = Math.ceil(names.length / COLS);
const W = COLS * S * SCALE, H = rows * S * SCALE;
const out = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const c = ((x >> 3) + (y >> 3)) & 1 ? 58 : 40;
  const i = (y * W + x) * 4;
  out[i] = c; out[i + 1] = c; out[i + 2] = c + 8; out[i + 3] = 255;
}
const buf = atlas._ctx.buf;
names.forEach((name, idx) => {
  const ti = TEXTURES.indexOf(name);
  if (ti < 0) throw new Error('texture inconnue : ' + name);
  const gx = (idx % COLS) * S, gy = ((idx / COLS) | 0) * S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const si = (y * atlas.width + ti * S + x) * 4;
    const a = buf[si + 3] / 255;
    for (let dy = 0; dy < SCALE; dy++) for (let dx = 0; dx < SCALE; dx++) {
      const px = (gx + x) * SCALE + dx, py = (gy + y) * SCALE + dy;
      const di = (py * W + px) * 4;
      out[di]     = buf[si] * a + out[di] * (1 - a);
      out[di + 1] = buf[si + 1] * a + out[di + 1] * (1 - a);
      out[di + 2] = buf[si + 2] * a + out[di + 2] * (1 - a);
      out[di + 3] = 255;
    }
  }
});
writePNG(outPath, W, H, out);
console.log('OK', TEXTURES.length, 'tuiles ->', outPath);
console.log(TEXTURES.map((n, i) => (i % COLS === 0 ? '\n' : '') + i + ':' + n).join('  '));
