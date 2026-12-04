/* Faux canvas 2D minimal pour faire tourner generateTextureAtlas() hors du navigateur.
   Implémente exactement les APIs utilisées par les drawers :
   fillStyle/fillRect, clearRect, save/restore/translate, clip (rect), beginPath/rect/
   moveTo/lineTo/arc/ellipse/fill/stroke, imageSmoothingEnabled. */
'use strict';

function parseColor(str) {
  if (typeof str !== 'string') return [0, 0, 0, 255];
  str = str.trim();
  if (str[0] === '#') {
    const h = str.slice(1);
    if (h.length === 3 || h.length === 4) {
      const r = parseInt(h[0] + h[0], 16), g = parseInt(h[1] + h[1], 16), b = parseInt(h[2] + h[2], 16);
      const a = h.length === 4 ? parseInt(h[3] + h[3], 16) : 255;
      return [r, g, b, a];
    }
    if (h.length === 6 || h.length === 8) {
      const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255;
      return [r, g, b, a];
    }
    return [0, 0, 0, 255];
  }
  const m = str.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const parts = m[1].split(',').map(s => parseFloat(s));
    const a = parts.length > 3 ? (parts[3] <= 1 ? Math.round(parts[3] * 255) : parts[3]) : 255;
    return [parts[0] | 0, parts[1] | 0, parts[2] | 0, a];
  }
  return [0, 0, 0, 255];
}

class FakeCanvas {
  constructor() { this.width = 300; this.height = 150; this._ctx = null; }
  getContext(kind) {
    if (kind !== '2d') throw new Error('FakeCanvas: only 2d');
    if (!this._ctx) this._ctx = new FakeCtx(this);
    return this._ctx;
  }
}

class FakeCtx {
  constructor(canvas) {
    this.canvas = canvas;
    this.buf = null; // créé à la première écriture (width/height pas forcément fixés)
    this._stack = [];
    this.fillStyle = '#000';
    this.strokeStyle = '#000';
    this.lineWidth = 1;
    this.imageSmoothingEnabled = false;
    this._tx = 0; this._ty = 0;
    this._clipBox = null; // [x0,y0,x1,y1]
    this._path = [];
  }
  _ensure() {
    const need = this.canvas.width * this.canvas.height * 4;
    if (!this.buf || this.buf.length !== need) {
      const nb = new Uint8ClampedArray(need);
      if (this.buf) nb.set(this.buf.subarray(0, Math.min(this.buf.length, need)));
      this.buf = nb;
    }
  }
  save() { this._stack.push({ tx: this._tx, ty: this._ty, clip: this._clipBox, f: this.fillStyle, s: this.strokeStyle, lw: this.lineWidth }); }
  restore() {
    const s = this._stack.pop();
    if (s) { this._tx = s.tx; this._ty = s.ty; this._clipBox = s.clip; this.fillStyle = s.f; this.strokeStyle = s.s; this.lineWidth = s.lw; }
  }
  translate(x, y) { this._tx += x; this._ty += y; }
  beginPath() { this._path = []; }
  rect(x, y, w, h) { this._path = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }
  clip() {
    // seuls des rectangles axis-alignés sont utilisés
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of this._path) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    if (!this._path.length) { this._clipBox = [0, 0, 0, 0]; return; }
    const bx0 = Math.max(0, Math.floor(x0 + this._tx)), by0 = Math.max(0, Math.floor(y0 + this._ty));
    const bx1 = Math.min(this.canvas.width, Math.ceil(x1 + this._tx)), by1 = Math.min(this.canvas.height, Math.ceil(y1 + this._ty));
    if (this._clipBox) {
      this._clipBox = [Math.max(this._clipBox[0], bx0), Math.max(this._clipBox[1], by0), Math.min(this._clipBox[2], bx1), Math.min(this._clipBox[3], by1)];
    } else this._clipBox = [bx0, by0, bx1, by1];
  }
  moveTo(x, y) { this._path.push([x, y]); }
  lineTo(x, y) { this._path.push([x, y]); }
  arc(cx, cy, r, a0, a1) { const n = 28; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; this._path.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } }
  ellipse(cx, cy, rx, ry, rot, a0, a1) {
    const n = 32;
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n;
      const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
      this._path.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
    }
  }
  _plot(x, y, c) {
    this._ensure();
    if (x < 0 || y < 0 || x >= this.canvas.width || y >= this.canvas.height) return;
    if (this._clipBox) {
      const b = this._clipBox;
      if (x < b[0] || y < b[1] || x >= b[2] || y >= b[3]) return;
    }
    const i = (y * this.canvas.width + x) * 4;
    const sa = c[3] / 255;
    if (sa >= 1) { this.buf[i] = c[0]; this.buf[i + 1] = c[1]; this.buf[i + 2] = c[2]; this.buf[i + 3] = 255; return; }
    if (sa <= 0) return;
    const da = this.buf[i + 3] / 255;
    const oa = sa + da * (1 - sa);
    if (oa <= 0) { this.buf[i + 3] = 0; return; }
    this.buf[i]     = (c[0] * sa + this.buf[i]     * da * (1 - sa)) / oa;
    this.buf[i + 1] = (c[1] * sa + this.buf[i + 1] * da * (1 - sa)) / oa;
    this.buf[i + 2] = (c[2] * sa + this.buf[i + 2] * da * (1 - sa)) / oa;
    this.buf[i + 3] = oa * 255;
  }
  fillRect(x, y, w, h) {
    const c = parseColor(this.fillStyle);
    const x0 = Math.round(x + this._tx), y0 = Math.round(y + this._ty);
    for (let yy = y0; yy < y0 + h; yy++) for (let xx = x0; xx < x0 + w; xx++) this._plot(xx, yy, c);
  }
  clearRect(x, y, w, h) {
    this._ensure();
    const x0 = Math.round(x + this._tx), y0 = Math.round(y + this._ty);
    for (let yy = y0; yy < y0 + h; yy++) for (let xx = x0; xx < x0 + w; xx++) {
      if (xx < 0 || yy < 0 || xx >= this.canvas.width || yy >= this.canvas.height) continue;
      if (this._clipBox) { const b = this._clipBox; if (xx < b[0] || yy < b[1] || xx >= b[2] || yy >= b[3]) continue; }
      const i = (yy * this.canvas.width + xx) * 4;
      this.buf[i] = this.buf[i + 1] = this.buf[i + 2] = this.buf[i + 3] = 0;
    }
  }
  fill() {
    const c = parseColor(this.fillStyle), pts = this._path;
    if (pts.length < 3) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const tx = this._tx, ty = this._ty;
    for (let yy = Math.floor(y0 + ty); yy <= Math.ceil(y1 + ty); yy++) {
      for (let xx = Math.floor(x0 + tx); xx <= Math.ceil(x1 + tx); xx++) {
        const px = xx - tx + 0.5, py = yy - ty + 0.5;
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
          if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
        }
        if (inside) this._plot(xx, yy, c);
      }
    }
  }
  stroke() {
    const c = parseColor(this.strokeStyle), pts = this._path;
    const r = Math.max(0.5, this.lineWidth / 2);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.ceil(len * 2));
      for (let k = 0; k <= steps; k++) {
        const x = ax + (bx - ax) * k / steps + this._tx, y = ay + (by - ay) * k / steps + this._ty;
        if (r <= 0.6) this._plot(Math.round(x), Math.round(y), c);
        else for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
          if (dx * dx + dy * dy <= r * r) this._plot(Math.round(x + dx), Math.round(y + dy), c);
      }
    }
  }
  getImageData(x, y, w, h) {
    this._ensure();
    // dans generateTextureAtlas, le contexte est translaté : on lit aux coords du jeu
    const ox = Math.round(this._tx), oy = Math.round(this._ty);
    const data = new Uint8ClampedArray(w * h * 4);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const si = ((oy + y + yy) * this.canvas.width + (ox + x + xx)) * 4, di = (yy * w + xx) * 4;
      data[di] = this.buf[si]; data[di + 1] = this.buf[si + 1]; data[di + 2] = this.buf[si + 2]; data[di + 3] = this.buf[si + 3];
    }
    return { data, width: w, height: h };
  }
  putImageData(img, x, y) {
    this._ensure();
    const ox = Math.round(this._tx), oy = Math.round(this._ty);
    for (let yy = 0; yy < img.height; yy++) for (let xx = 0; xx < img.width; xx++) {
      const tx = ox + x + xx, ty = oy + y + yy;
      if (tx < 0 || ty < 0 || tx >= this.canvas.width || ty >= this.canvas.height) continue;
      const si = (yy * img.width + xx) * 4, di = (ty * this.canvas.width + tx) * 4;
      this.buf[di] = img.data[si]; this.buf[di + 1] = img.data[si + 1]; this.buf[di + 2] = img.data[si + 2]; this.buf[di + 3] = img.data[si + 3];
    }
  }
}

module.exports = {
  FakeCanvas, FakeCtx, parseColor,
  fakeDocument: { createElement: (tag) => tag === 'canvas' ? new FakeCanvas() : null },
};
