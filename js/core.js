'use strict';
/* Lumen Photo Editor — core: namespace, helpers, document model, history */
(() => {
const L = window.L = {
  docs: [], doc: null, toolId: 'move', fg: '#000000', bg: '#ffffff', modal: 0,
  clip: null, lastFilter: null, pf: null, xf: null, stroke: null,
};
let uid = 1;
L.uid = () => uid++;
L.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
L.mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
L.cx = (c, o) => c.getContext('2d', o);
L.copyCanvas = c => { const n = L.mk(c.width, c.height); L.cx(n).drawImage(c, 0, 0); return n; };
L.el = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};
L.$ = s => document.querySelector(s);

/* ---- events ---- */
const handlers = {};
L.on = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); };
L.emit = (ev, a) => { (handlers[ev] || []).forEach(f => f(a)); };

/* ---- colour helpers ---- */
L.hexToRgb = h => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
L.rgbToHex = (r, g, b) => '#' + [r, g, b].map(v => L.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
L.rgb2hsv = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h /= 6; if (h < 0) h += 1; } return [h, mx ? d / mx : 0, mx]; };
L.hsv2rgb = (h, s, v) => { const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s); const m = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6]; return m.map(x => Math.round(x * 255)); };
L.rgba = (hex, a) => { const [r, g, b] = L.hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
L.setFg = h => { L.fg = h; L.emit('color'); };
L.setBg = h => { L.bg = h; L.emit('color'); };

/* ---- blend modes ---- */
L.BLENDS = [['source-over', 'Normal'], null, ['darken', 'Darken'], ['multiply', 'Multiply'], ['color-burn', 'Color Burn'], null,
  ['lighten', 'Lighten'], ['screen', 'Screen'], ['color-dodge', 'Color Dodge'], ['lighter', 'Linear Dodge (Add)'], null,
  ['overlay', 'Overlay'], ['soft-light', 'Soft Light'], ['hard-light', 'Hard Light'], null,
  ['difference', 'Difference'], ['exclusion', 'Exclusion'], null,
  ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Color'], ['luminosity', 'Luminosity']];

/* ---- documents & layers ---- */
L.newLayer = (o = {}) => Object.assign({
  id: L.uid(), name: 'Layer', type: 'raster', visible: true, opacity: 1, blend: 'source-over', locked: false,
  canvas: null, x: 0, y: 0, mask: null, mx: 0, my: 0, maskOn: true, fx: null, adj: null, text: null, raw: null,
}, o);
L.newDoc = (name, w, h) => ({
  id: L.uid(), name, w: Math.round(w), h: Math.round(h), layers: [], activeId: null, sel: null, editMask: false,
  undo: [], redo: [], pending: null, zoom: 1, px: 0, py: 0, saved: true, raws: {}, handle: null,
});
L.addDoc = d => { L.docs.push(d); L.setDoc(d); };
L.setDoc = d => {
  if (L.cancelModes) L.cancelModes();
  L.doc = d; L.emit('docs'); L.emit('layers'); L.emit('history'); L.emit('sel');
  if (d && !d._fitted) { d._fitted = true; L.fit && L.fit(); }
  L.redraw && L.redraw();
};
L.closeDoc = d => {
  const i = L.docs.indexOf(d); if (i < 0) return;
  L.docs.splice(i, 1);
  L.setDoc(L.docs[Math.min(i, L.docs.length - 1)] || null);
};
L.active = () => L.doc && L.doc.layers.find(l => l.id === L.doc.activeId) || null;
L.layerIndex = id => L.doc.layers.findIndex(l => l.id === id);
L.addLayer = (layer, above) => {
  const d = L.doc; let i = d.layers.length;
  if (above !== false) { const a = L.layerIndex(d.activeId); if (a >= 0) i = a + 1; }
  d.layers.splice(i, 0, layer); d.activeId = layer.id; d.editMask = false; return layer;
};
/* make sure a raster layer's canvas (and mask) covers the whole document so tools can paint anywhere */
L.ensureCover = layer => {
  const d = L.doc;
  const grow = (cv, x, y, fill) => {
    const x0 = Math.min(x, 0), y0 = Math.min(y, 0), x1 = Math.max(x + cv.width, d.w), y1 = Math.max(y + cv.height, d.h);
    if (x0 === x && y0 === y && x1 === x + cv.width && y1 === y + cv.height) return null;
    const n = L.mk(x1 - x0, y1 - y0), c = L.cx(n);
    if (fill) { c.fillStyle = '#000'; c.fillRect(0, 0, n.width, n.height); c.clearRect(x - x0, y - y0, cv.width, cv.height); }
    c.drawImage(cv, x - x0, y - y0); return { n, x: x0, y: y0 };
  };
  if (layer.type !== 'adjust') {
    if (!layer.canvas) { layer.canvas = L.mk(d.w, d.h); layer.x = 0; layer.y = 0; }
    else { const g = grow(layer.canvas, layer.x, layer.y, false); if (g) { layer.canvas = g.n; layer.x = g.x; layer.y = g.y; } }
  }
  if (layer.mask) { const g = grow(layer.mask, layer.mx, layer.my, true); if (g) { layer.mask = g.n; layer.mx = g.x; layer.my = g.y; } }
};

/* ---- history: structural snapshots (shallow, canvases are copy-on-write) + pixel tile patches ---- */
const snap = d => ({ w: d.w, h: d.h, activeId: d.activeId, sel: d.sel, editMask: d.editMask, layers: d.layers.map(l => ({ ...l })) });
const restore = (d, s) => { d.w = s.w; d.h = s.h; d.activeId = s.activeId; d.sel = s.sel; d.editMask = s.editMask; d.layers = s.layers.map(l => ({ ...l })); };
const swapPatches = ps => {
  for (const p of ps) {
    const t = L.mk(p.w, p.h); L.cx(t).drawImage(p.canvas, -p.x, -p.y);
    const c = L.cx(p.canvas); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.clearRect(p.x, p.y, p.w, p.h); c.drawImage(p.data, p.x, p.y); c.restore();
    p.data = t;
  }
};
const TILE = 256, BUDGET = 1.6e9;
const entryBytes = e => {
  let b = 0; for (const p of e.patches) b += p.w * p.h * 4;
  const cur = new Set(); for (const l of e.after.layers) { cur.add(l.canvas); cur.add(l.mask); } cur.add(e.after.sel);
  const seen = new Set();
  const add = c => { if (c && !cur.has(c) && !seen.has(c)) { seen.add(c); b += c.width * c.height * 4; } };
  for (const l of e.before.layers) { add(l.canvas); add(l.mask); } add(e.before.sel);
  return b;
};
L.hist = {
  begin(name) { const d = L.doc; if (d.pending) this.commit(); d.pending = { name, before: snap(d), patches: [], seen: new Set() }; },
  /* call before changing pixels in-place inside rect (canvas-local coords) */
  touch(canvas, x, y, w, h) {
    const p = L.doc.pending; if (!p) return;
    if (!canvas._hid) canvas._hid = L.uid();
    const tx0 = Math.max(0, Math.floor(x / TILE)), ty0 = Math.max(0, Math.floor(y / TILE));
    const tx1 = Math.min(Math.ceil(canvas.width / TILE), Math.ceil((x + w) / TILE)), ty1 = Math.min(Math.ceil(canvas.height / TILE), Math.ceil((y + h) / TILE));
    for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
      const key = canvas._hid + ':' + tx + ':' + ty; if (p.seen.has(key)) continue; p.seen.add(key);
      const px = tx * TILE, py = ty * TILE, pw = Math.min(TILE, canvas.width - px), ph = Math.min(TILE, canvas.height - py);
      const data = L.mk(pw, ph); L.cx(data).drawImage(canvas, -px, -py);
      p.patches.push({ canvas, x: px, y: py, w: pw, h: ph, data });
    }
  },
  commit() {
    const d = L.doc, p = d && d.pending; if (!p) return;
    d.pending = null;
    const e = { name: p.name, before: p.before, after: snap(d), patches: p.patches }; e.bytes = entryBytes(e);
    d.undo.push(e); d.redo = []; d.saved = false;
    let total = d.undo.reduce((s, x) => s + x.bytes, 0);
    while (d.undo.length > 1 && (total > BUDGET || d.undo.length > 100)) total -= d.undo.shift().bytes;
    L.emit('history'); L.emit('layers'); L.emit('docs');
  },
  cancel() { const d = L.doc, p = d && d.pending; if (!p) return; d.pending = null; swapPatches(p.patches); restore(d, p.before); L.emit('layers'); L.emit('sel'); L.redraw(); },
  undo() { const d = L.doc; if (!d || !d.undo.length) return; if (L.cancelModes) L.cancelModes(); const e = d.undo.pop(); this.sz = d.w + 'x' + d.h; swapPatches(e.patches); restore(d, e.before); d.redo.push(e); this.after(); },
  redo() { const d = L.doc; if (!d || !d.redo.length) return; if (L.cancelModes) L.cancelModes(); const e = d.redo.pop(); this.sz = d.w + 'x' + d.h; swapPatches(e.patches); restore(d, e.after); d.undo.push(e); this.after(); },
  goto(n) { const d = L.doc; while (d.undo.length > n) this.undo(); while (d.undo.length < n && d.redo.length) this.redo(); },
  after() { const d = L.doc; d.saved = false; if (this.sz !== d.w + 'x' + d.h && L.fit) L.fit(); L.emit('history'); L.emit('layers'); L.emit('sel'); L.emit('docs'); L.redraw(); },
};
/* run fn as one undoable step */
L.edit = (name, fn) => { L.hist.begin(name); try { fn(); } catch (e) { L.hist.cancel(); throw e; } L.hist.commit(); L.emit('sel'); L.redraw(); };

/* ---- busy overlay / toast ---- */
L.busy = async (msg, fn) => {
  const o = L.$('#busy'); L.$('#busymsg').textContent = msg; o.hidden = false;
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  try { return await fn(m => { L.$('#busymsg').textContent = m; }); }
  catch (e) { console.error(e); L.toast('Something went wrong: ' + (e.message || e), 6000); }
  finally { o.hidden = true; }
};
let toastT;
L.toast = (msg, ms = 3500) => { const t = L.$('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); };
})();
