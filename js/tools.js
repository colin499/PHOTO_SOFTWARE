'use strict';
/* Lumen — tool plumbing, selections, painting & retouching tools */
(() => {
const L = window.L, G = L.GL;
const T = L.tools = {}; L.O = {};
L.defTool = (id, o) => { T[id] = Object.assign({ id, opts: [] }, o); L.O[id] = {}; for (const u of T[id].opts) if (u.k) L.O[id][u.k] = u.def; };
const O = () => L.O[L.toolId];
const lumOf = hex => { const [r, g, b] = L.hexToRgb(hex); return (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255; };

/* ---------- selections ---------- */
const bcache = new WeakMap();
L.selBounds = (cv = L.doc && L.doc.sel) => {
  if (!cv) return null; if (bcache.has(cv)) return bcache.get(cv);
  const w = cv.width, h = cv.height, t = L.mk(w, h), x = L.cx(t, { willReadFrequently: true }); x.drawImage(cv, 0, 0);
  const d = new Uint32Array(x.getImageData(0, 0, w, h).data.buffer); let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < h; y++) { let any = false; for (let xx = 0; xx < w; xx++, i++) if (d[i] >>> 24 > 8) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; any = true; } if (any) { if (y < y0) y0 = y; y1 = y; } }
  const b = x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; bcache.set(cv, b); return b;
};
L.setBounds = (cv, b) => { const d = L.doc; const x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y)), x1 = Math.min(d.w, Math.ceil(b.x + b.w)), y1 = Math.min(d.h, Math.ceil(b.y + b.h)); bcache.set(cv, x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null); };
/* combine a shape (doc-sized canvas, alpha = selected) with the current selection; inside a history step */
L.selCombine = (shape, mode) => {
  const d = L.doc; let n = shape;
  if (d.sel && mode && mode !== 'new') { n = L.copyCanvas(d.sel); const c = L.cx(n); c.globalCompositeOperation = { add: 'source-over', sub: 'destination-out', int: 'destination-in' }[mode]; c.drawImage(shape, 0, 0); }
  else if (!d.sel && (mode === 'sub' || mode === 'int')) n = null;
  if (n && !L.selBounds(n)) n = null;
  d.sel = n;
};
L.selShape = (name, mode, draw, feather, bounds) => {
  const d = L.doc; let s = L.mk(d.w, d.h); const c = L.cx(s); c.fillStyle = '#000'; draw(c);
  if (feather > 0 && G.ok) s = G.applyCopy(s, 'selfeather', { r: feather });
  else if (bounds && (!mode || mode === 'new')) L.setBounds(s, bounds);
  L.edit(name, () => L.selCombine(s, mode));
};
const modMode = e => e.shiftKey && e.altKey ? 'int' : e.shiftKey ? 'add' : e.altKey ? 'sub' : (O().mode || 'new');
L.selOp = (name, fn) => { const d = L.doc; if (!d) return; L.edit(name, () => { d.sel = fn(d.sel); if (d.sel && !L.selBounds(d.sel)) d.sel = null; }); };
L.selectAll = () => L.selOp('Select All', () => { const s = L.mk(L.doc.w, L.doc.h), c = L.cx(s); c.fillRect(0, 0, s.width, s.height); return s; });
L.deselect = () => { if (L.doc && L.doc.sel) L.selOp('Deselect', () => null); };
L.selInverse = () => L.selOp('Inverse', s => { const n = L.mk(L.doc.w, L.doc.h), c = L.cx(n); c.fillRect(0, 0, n.width, n.height); if (s) { c.globalCompositeOperation = 'destination-out'; c.drawImage(s, 0, 0); } return n; });
L.selFromMask = (mask, w, h, b, name, mode) => {
  const img = new ImageData(b.w, b.h), u = new Uint32Array(img.data.buffer);
  for (let y = 0; y < b.h; y++) { let i = (b.y + y) * w + b.x, o = y * b.w; for (let x = 0; x < b.w; x++, i++, o++) if (mask[i]) u[o] = 0xff000000; }
  const s = L.mk(w, h); L.cx(s).putImageData(img, b.x, b.y);
  L.edit(name, () => L.selCombine(s, mode));
};
/* clip a context to the selection is not possible for soft masks, so tools mask their stroke buffer instead */

/* ---------- pixel access ---------- */
L.layerData = l => { const d = L.doc, t = L.mk(d.w, d.h), x = L.cx(t, { willReadFrequently: true }); if (l.canvas) x.drawImage(l.canvas, l.x, l.y); return x.getImageData(0, 0, d.w, d.h); };
L.flatData = () => { const d = L.doc, f = L.flatten(d), t = L.mk(d.w, d.h), x = L.cx(t, { willReadFrequently: true }); x.drawImage(f, 0, 0); return x.getImageData(0, 0, d.w, d.h); };
L.flood = (img, sx, sy, tol, contiguous, box) => {
  const w = img.width, h = img.height, d = img.data, mask = new Uint8Array(w * h);
  const bx0 = box ? box.x0 : 0, by0 = box ? box.y0 : 0, bx1 = box ? box.x1 : w - 1, by1 = box ? box.y1 : h - 1;
  const p0 = (sy * w + sx) * 4, r0 = d[p0], g0 = d[p0 + 1], b0 = d[p0 + 2], a0 = d[p0 + 3];
  const ok = i => { const p = i * 4; return Math.abs(d[p] - r0) <= tol && Math.abs(d[p + 1] - g0) <= tol && Math.abs(d[p + 2] - b0) <= tol && Math.abs(d[p + 3] - a0) <= tol; };
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const mark = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  if (!contiguous) { for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) { const i = y * w + x; if (ok(i)) { mask[i] = 1; mark(x, y); } } }
  else {
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop(); let x = stack.pop(); let i = y * w + x;
      if (mask[i] || !ok(i)) continue;
      while (x > bx0 && !mask[i - 1] && ok(i - 1)) { x--; i--; }
      let up = false, dn = false;
      for (; x <= bx1 && !mask[i] && ok(i); x++, i++) {
        mask[i] = 1; mark(x, y);
        if (y > by0) { const t = !mask[i - w] && ok(i - w); if (t && !up) stack.push(x, y - 1); up = t; }
        if (y < by1) { const t = !mask[i + w] && ok(i + w); if (t && !dn) stack.push(x, y + 1); dn = t; }
      }
    }
  }
  return x1 < 0 ? null : { mask, b: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
};

/* ---------- paint target & stroke buffer ---------- */
L.target = (name, o = {}) => {
  const d = L.doc, l = L.active();
  if (!l) { L.toast('Select a layer first'); return null; }
  if (l.locked) { L.toast('This layer is locked. Click the lock icon in the Layers panel to unlock it.'); return null; }
  if (!l.visible) { L.toast('This layer is hidden.'); return null; }
  L.hist.begin(name);
  const isMask = l.type === 'adjust' || (d.editMask && !!l.mask);
  if (l.type === 'adjust' && !l.mask) { l.mask = L.mk(d.w, d.h); const c = L.cx(l.mask); c.fillRect(0, 0, d.w, d.h); l.mx = l.my = 0; }
  if (l.type === 'text' && !isMask) { if (o.noText) { L.hist.cancel(); L.toast('Rasterize the text layer first (Layer ▸ Rasterize)'); return null; } l.type = 'raster'; l.text = null; L.toast('Text layer was converted to pixels'); }
  L.ensureCover(l);
  return isMask ? { l, cv: l.mask, ox: l.mx, oy: l.my, isMask: true } : { l, cv: l.canvas, ox: l.x, oy: l.y, isMask: false };
};
const sbuf = () => { const d = L.doc; if (!L.sb || L.sb.width !== d.w || L.sb.height !== d.h) L.sb = L.mk(d.w, d.h); return L.sb; };
L.strokeStart = (tg, o) => { const sb = sbuf(), c = L.cx(sb); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, sb.width, sb.height);
  L.stroke = Object.assign({ layerId: tg.l.id, isMask: tg.isMask, canvas: sb, ctx: c, opacity: 1, erase: false, blend: 'source-over', b: null }, o); return L.stroke; };
L.strokeBox = (x, y, w, h) => { const s = L.stroke, b = s.b; if (!b) s.b = { x0: x, y0: y, x1: x + w, y1: y + h }; else { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x + w); b.y1 = Math.max(b.y1, y + h); } };
const boxRect = () => { const d = L.doc, b = L.stroke && L.stroke.b; if (!b) return null; const x = Math.max(0, Math.floor(b.x0) - 1), y = Math.max(0, Math.floor(b.y0) - 1), x1 = Math.min(d.w, Math.ceil(b.x1) + 1), y1 = Math.min(d.h, Math.ceil(b.y1) + 1); return x1 > x && y1 > y ? { x, y, w: x1 - x, h: y1 - y } : null; };
L.strokeCommit = tg => {
  const s = L.stroke, d = L.doc, b = boxRect();
  if (b) {
    if (d.sel) { s.ctx.save(); s.ctx.globalAlpha = 1; s.ctx.globalCompositeOperation = 'destination-in'; s.ctx.drawImage(d.sel, 0, 0); s.ctx.restore(); }
    const c = L.cx(tg.cv); L.hist.touch(tg.cv, b.x - tg.ox, b.y - tg.oy, b.w, b.h);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = s.opacity; c.globalCompositeOperation = s.erase ? 'destination-out' : s.blend;
    c.drawImage(s.canvas, b.x, b.y, b.w, b.h, b.x - tg.ox, b.y - tg.oy, b.w, b.h); c.restore();
  }
  L.stroke = null; L.hist.commit(); L.redraw();
};

/* ---------- brush tips ---------- */
const tips = new Map();
L.tip = (size, hard, color) => {
  const s = Math.max(1, Math.round(size)), key = s + '|' + hard + '|' + color; let t = tips.get(key); if (t) return t;
  t = L.mk(s, s); const c = L.cx(t), r = s / 2;
  if (s <= 2) { c.fillStyle = color; c.fillRect(0, 0, s, s); }
  else { const g = c.createRadialGradient(r, r, 0, r, r, r), h = L.clamp(hard, 0, 0.995);
    g.addColorStop(0, color); g.addColorStop(h, color);
    if (h < 0.99) { g.addColorStop(h + (1 - h) * 0.5, L.rgba(color, 0.32)); g.addColorStop(1, L.rgba(color, 0)); } else g.addColorStop(1, L.rgba(color, 0));
    c.fillStyle = g; c.beginPath(); c.arc(r, r, r, 0, 6.2832); c.fill(); }
  if (tips.size > 40) tips.clear(); tips.set(key, t); return t;
};
/* walk from last point to p, calling fn(x,y,pressure) at even spacing */
const walker = spacingFn => { let last = null, carry = 0; return { reset() { last = null; carry = 0; },
  to(p, fn) { if (!last) { last = { x: p.x, y: p.y }; fn(p.x, p.y, p.pr); return; }
    const dx = p.x - last.x, dy = p.y - last.y, dist = Math.hypot(dx, dy), sp = Math.max(0.5, spacingFn()); let t = sp - carry;
    while (t <= dist) { fn(last.x + dx * t / dist, last.y + dy * t / dist, p.pr); t += sp; }
    carry = dist - (t - sp); last = { x: p.x, y: p.y }; } }; };
const BR = (size = 40, hard = 50) => [{ k: 'size', label: 'Size', min: 1, max: 2000, def: size, step: 1, unit: 'px', log: true }, { k: 'hard', label: 'Hardness', min: 0, max: 100, def: hard, step: 1, unit: '%' }];
const pSize = pr => O().size * (pr != null ? 0.25 + 0.75 * pr : 1);
let lastEnd = null;

function paintTool(id, name, key, hint, extra) {
  let tg, w = walker(() => O().size * (O().hard > 80 ? 0.08 : 0.14));
  const dab = (x, y, pr) => { const o = O(), s = pSize(pr), t = L.tip(s, o.hard / 100, tg.isMask ? '#000000' : (extra.erase ? '#000000' : L.fg)), c = L.stroke.ctx; c.globalAlpha = o.flow / 100; c.drawImage(t, x - t.width / 2, y - t.height / 2); L.strokeBox(x - s / 2, y - s / 2, s, s); };
  L.defTool(id, { name, key, hint, brush: true, icon: extra.icon,
    opts: [...BR(extra.size || 40, extra.hard == null ? 50 : extra.hard), { k: 'opacity', label: 'Opacity', min: 1, max: 100, def: 100, unit: '%' }, { k: 'flow', label: 'Flow', min: 1, max: 100, def: 100, unit: '%' }, ...(extra.erase ? [] : [{ k: 'blend', label: 'Mode', type: 'select', def: 'source-over', opts: L.BLENDS.filter(Boolean) }])],
    down(p, e) { tg = L.target(name); if (!tg) return false; const o = O(); let erase = !!extra.erase;
      if (tg.isMask && !extra.erase) erase = lumOf(L.fg) < 0.5;   /* on a mask: dark colours hide, light colours reveal */
      L.strokeStart(tg, { opacity: o.opacity / 100, erase, blend: tg.isMask ? 'source-over' : (o.blend || 'source-over') });
      w.reset(); if (e.shiftKey && lastEnd) w.to({ x: lastEnd.x, y: lastEnd.y, pr: p.pr }, () => {}); w.to(p, dab); L.redraw(); },
    move(p) { if (!L.stroke) return; w.to(p, dab); L.redraw(); },
    up(p) { if (!L.stroke) return; lastEnd = { x: p.x, y: p.y }; L.strokeCommit(tg); },
  });
}
paintTool('brush', 'Brush', 'b', 'Paint with the foreground colour. [ and ] change size. Shift-click draws a straight line from the last point.', { icon: 'brush' });
paintTool('eraser', 'Eraser', 'e', 'Erase pixels to transparent. On a layer mask it hides the layer.', { erase: true, icon: 'eraser', hard: 80 });

/* ---------- clone stamp / healing ---------- */
let cloneSrc = null, cloneOff = null;
const boxBlur = (src, w, h, r) => { /* separable box blur on Float32Array (single channel) */
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; const o = y * w; for (let x = -r; x < w; x++) { const a = x + r, b = x - r - 1; if (a < w) { s += src[o + a]; n++; } if (b >= 0) { s -= src[o + b]; n--; } if (x >= 0) tmp[o + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { const a = y + r, b = y - r - 1; if (a < h) { s += tmp[a * w + x]; n++; } if (b >= 0) { s -= tmp[b * w + x]; n--; } if (y >= 0) out[y * w + x] = s / n; } }
  return out;
};
/* smooth (harmonic) fill of hole pixels from their surroundings, multi-scale */
const inpaint = (ch, hole, w, h) => {
  let cnt = 0; for (let i = 0; i < hole.length; i++) cnt += hole[i];
  if (!cnt) return;
  if (w > 8 && h > 8 && cnt > 16) {
    const w2 = (w + 1) >> 1, h2 = (h + 1) >> 1, c2 = new Float32Array(w2 * h2), h2m = new Uint8Array(w2 * h2);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { let s = 0, n = 0; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const xx = x * 2 + dx, yy = y * 2 + dy; if (xx < w && yy < h && !hole[yy * w + xx]) { s += ch[yy * w + xx]; n++; } } if (n) c2[y * w2 + x] = s / n; else h2m[y * w2 + x] = 1; }
    inpaint(c2, h2m, w2, h2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hole[y * w + x]) ch[y * w + x] = c2[(y >> 1) * w2 + (x >> 1)];
  } else { let s = 0, n = 0; for (let i = 0; i < ch.length; i++) if (!hole[i]) { s += ch[i]; n++; } const m = n ? s / n : 128; for (let i = 0; i < ch.length; i++) if (hole[i]) ch[i] = m; }
  for (let it = 0; it < 24; it++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!hole[i]) continue;
    ch[i] = (ch[x > 0 ? i - 1 : i] + ch[x < w - 1 ? i + 1 : i] + ch[y > 0 ? i - w : i] + ch[y < h - 1 ? i + w : i]) / 4; }
};
/* Heal the area marked in maskCv (doc-aligned alpha) on target tg: smooth tone from surroundings + fine texture from a source patch */
L.heal = (tg, maskCv, b, off, srcCv, maxPx = 1.2e6) => {
  const d = L.doc, pad = Math.ceil(Math.max(10, Math.min(b.w, b.h) * 0.3));
  const x0 = Math.max(0, b.x - pad), y0 = Math.max(0, b.y - pad), x1 = Math.min(d.w, b.x + b.w + pad), y1 = Math.min(d.h, b.y + b.h + pad), w = x1 - x0, h = y1 - y0;
  const k = Math.min(1, Math.sqrt(maxPx / (w * h))), ww = Math.max(2, Math.round(w * k)), hh = Math.max(2, Math.round(h * k));
  const grab = (cv, sx, sy) => { const t = L.mk(ww, hh), c = L.cx(t, { willReadFrequently: true }); c.drawImage(cv, sx, sy, w, h, 0, 0, ww, hh); return c.getImageData(0, 0, ww, hh).data; };
  const A = grab(tg.cv, x0 - tg.ox, y0 - tg.oy), Mk = grab(maskCv, x0, y0), n = ww * hh;
  const hole = new Uint8Array(n); for (let i = 0; i < n; i++) hole[i] = Mk[i * 4 + 3] > 3 ? 1 : 0;
  const src = srcCv || tg.cv, sox = srcCv ? 0 : tg.ox, soy = srcCv ? 0 : tg.oy;
  if (!off) { /* pick the neighbouring patch that best matches the surroundings */
    const dist = Math.max(b.w, b.h) + pad; let best = null, bestC = Infinity;
    for (let a = 0; a < 8; a++) { const dx = Math.round(Math.cos(a * Math.PI / 4) * dist), dy = Math.round(Math.sin(a * Math.PI / 4) * dist);
      if (x0 + dx < 0 || y0 + dy < 0 || x1 + dx > d.w || y1 + dy > d.h) continue;
      const B = grab(src, x0 + dx - sox, y0 + dy - soy); let c = 0, m = 0; const step = Math.max(1, Math.floor(n / 3000));
      for (let i = 0; i < n; i += step) if (!hole[i]) { const p = i * 4; c += Math.abs(B[p] - A[p]) + Math.abs(B[p + 1] - A[p + 1]) + Math.abs(B[p + 2] - A[p + 2]); m++; }
      c = m ? c / m : 1e9; if (c < bestC) { bestC = c; best = { dx, dy, B }; } }
    off = best;
  } else off = { dx: off.dx, dy: off.dy, B: grab(src, x0 + off.dx - sox, y0 + off.dy - soy) };
  const out = new ImageData(ww, hh), r = Math.max(2, Math.round(Math.min(b.w, b.h) * k * 0.12));
  for (let c = 0; c < 3; c++) {
    const low = new Float32Array(n); for (let i = 0; i < n; i++) low[i] = A[i * 4 + c];
    inpaint(low, hole, ww, hh);
    if (off) { const Bc = new Float32Array(n); for (let i = 0; i < n; i++) Bc[i] = off.B[i * 4 + c]; const Bb = boxBlur(Bc, ww, hh, r); for (let i = 0; i < n; i++) low[i] += Bc[i] - Bb[i]; }
    for (let i = 0; i < n; i++) out.data[i * 4 + c] = low[i];
  }
  for (let i = 0; i < n; i++) out.data[i * 4 + 3] = 255;
  const small = L.mk(ww, hh); L.cx(small).putImageData(out, 0, 0);
  const res = L.mk(w, h), rc = L.cx(res); rc.imageSmoothingQuality = 'high'; rc.drawImage(small, 0, 0, w, h);
  rc.globalCompositeOperation = 'destination-in'; rc.drawImage(maskCv, x0, y0, w, h, 0, 0, w, h);
  if (d.sel && maskCv !== d.sel) rc.drawImage(d.sel, x0, y0, w, h, 0, 0, w, h);
  /* keep the layer's own transparency */
  const c = L.cx(tg.cv); L.hist.touch(tg.cv, x0 - tg.ox, y0 - tg.oy, w, h);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; c.drawImage(res, x0 - tg.ox, y0 - tg.oy); c.restore();
};

function cloneTool(id, name, key, hint, heal, icon) {
  let tg, src, stampCv, w = walker(() => O().size * 0.12);
  const dab = (x, y, pr) => { const o = O(), s = Math.max(2, Math.round(pSize(pr))), t = L.tip(s, o.hard / 100, '#000000');
    if (!stampCv || stampCv.width !== s) stampCv = L.mk(s, s);
    const c = L.cx(stampCv); c.globalCompositeOperation = 'copy'; c.drawImage(t, 0, 0); c.globalCompositeOperation = 'source-in';
    c.drawImage(src, -(x - cloneOff.dx - s / 2), -(y - cloneOff.dy - s / 2));
    const sc = L.stroke.ctx; sc.globalAlpha = heal ? 1 : o.flow / 100; sc.drawImage(stampCv, x - s / 2, y - s / 2); L.strokeBox(x - s / 2, y - s / 2, s, s); };
  L.defTool(id, { name, key, hint, brush: true, icon,
    opts: [...BR(60, heal ? 60 : 30), ...(heal ? [] : [{ k: 'opacity', label: 'Opacity', min: 1, max: 100, def: 100, unit: '%' }, { k: 'flow', label: 'Flow', min: 1, max: 100, def: 100, unit: '%' }]), { k: 'all', label: 'Sample all layers', type: 'check', def: false }, { k: 'aligned', label: 'Aligned', type: 'check', def: true }],
    down(p, e) {
      if (e.altKey) { cloneSrc = { x: p.x, y: p.y }; cloneOff = null; L.toast('Source point set — now paint over the area to fix'); return false; }
      if (!cloneSrc) { L.toast('Hold Option (Alt) and click to choose the area to copy from, then paint.'); return false; }
      tg = L.target(name); if (!tg || tg.isMask) { if (tg) { L.hist.cancel(); L.toast('Select the layer (not its mask) to use this tool'); } return false; }
      if (!cloneOff || !O().aligned) cloneOff = { dx: p.x - cloneSrc.x, dy: p.y - cloneSrc.y };
      if (O().all) src = L.copyCanvas(L.flatten()); else { src = L.mk(L.doc.w, L.doc.h); L.cx(src).drawImage(tg.cv, tg.ox, tg.oy); }
      L.strokeStart(tg, { opacity: heal ? 1 : O().opacity / 100 }); w.reset(); w.to(p, dab); L.redraw(); },
    move(p) { if (!L.stroke) return; w.to(p, dab); L.redraw(); },
    up() { if (!L.stroke) return;
      if (heal) { const b = boxRect(); if (b) L.heal(tg, L.stroke.canvas, b, { dx: -cloneOff.dx, dy: -cloneOff.dy }, src); L.stroke = null; L.hist.commit(); L.redraw(); }
      else L.strokeCommit(tg); src = null; },
    overlay(c) { if (!cloneSrc) return; const pt = L.hover && cloneOff && L.pointerDown ? { x: L.hover.x - cloneOff.dx, y: L.hover.y - cloneOff.dy } : cloneSrc; const [vx, vy] = L.toView(pt.x, pt.y);
      c.strokeStyle = '#fff'; c.lineWidth = 1; c.beginPath(); c.moveTo(vx - 7, vy); c.lineTo(vx + 7, vy); c.moveTo(vx, vy - 7); c.lineTo(vx, vy + 7); c.stroke(); c.strokeStyle = '#000'; c.strokeRect(vx - 1.5, vy - 1.5, 3, 3); },
  });
}
cloneTool('clone', 'Clone Stamp', 's', 'Copy one part of the photo over another. Option-click (Alt-click) to pick the source, then paint.', false, 'stamp');
cloneTool('heal', 'Healing Brush', '', 'Like Clone Stamp, but blends colour and light with the surroundings. Option-click a clean area first.', true, 'heal');

{ let tg, w = walker(() => O().size * 0.12);
  const dab = (x, y, pr) => { const s = pSize(pr), t = L.tip(s, 0.7, '#ff3b30'), c = L.stroke.ctx; c.drawImage(t, x - t.width / 2, y - t.height / 2); L.strokeBox(x - s / 2, y - s / 2, s, s); };
  L.defTool('spot', { name: 'Spot Healing Brush', key: 'j', icon: 'spot', brush: true, hint: 'Paint over a blemish, dust spot or small object and it is removed automatically.',
    opts: [{ k: 'size', label: 'Size', min: 1, max: 1000, def: 40, unit: 'px', log: true }, { k: 'all', label: 'Sample all layers', type: 'check', def: false }],
    down(p) { tg = L.target('Spot Healing Brush'); if (!tg) return false; if (tg.isMask) { L.hist.cancel(); L.toast('Select the layer (not its mask) to use this tool'); return false; }
      L.strokeStart(tg, { opacity: 0.45 }); w.reset(); w.to(p, dab); L.redraw(); },
    move(p) { if (!L.stroke) return; w.to(p, dab); L.redraw(); },
    up() { if (!L.stroke) return; const b = boxRect(); if (b) L.heal(tg, L.stroke.canvas, b, null, O().all ? L.copyCanvas(L.flatten()) : null); L.stroke = null; L.hist.commit(); L.redraw(); },
  }); }

/* ---------- local retouch tools (work directly on pixels) ---------- */
function localTool(id, name, key, hint, icon, opts, fn) {
  let tg, state, w = walker(() => O().size * 0.2);
  const dab = (x, y, pr) => {
    const o = O(), s = Math.max(2, Math.round(pSize(pr))), d = L.doc, cv = tg.cv;
    const x0 = Math.max(0, Math.round(x - s / 2 - tg.ox)), y0 = Math.max(0, Math.round(y - s / 2 - tg.oy)), x1 = Math.min(cv.width, x0 + s), y1 = Math.min(cv.height, y0 + s), ww = x1 - x0, hh = y1 - y0;
    if (ww < 1 || hh < 1) return;
    L.hist.touch(cv, x0, y0, ww, hh);
    const c = L.cx(cv), img = c.getImageData(x0, y0, ww, hh), dd = img.data; let sel = null;
    if (d.sel) { const t = L.mk(ww, hh), tc = L.cx(t, { willReadFrequently: true }); tc.drawImage(d.sel, x0 + tg.ox, y0 + tg.oy, ww, hh, 0, 0, ww, hh); sel = tc.getImageData(0, 0, ww, hh).data; }
    const cx = x - tg.ox - x0, cy = y - tg.oy - y0, r = s / 2, hard = o.hard == null ? 0.3 : o.hard / 100;
    const wt = new Float32Array(ww * hh);
    for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < ww; xx++) { const dist = Math.hypot(xx + 0.5 - cx, yy + 0.5 - cy) / r; let v = dist >= 1 ? 0 : dist <= hard ? 1 : 1 - (dist - hard) / (1 - hard); v = v * v * (3 - 2 * v); if (sel) v *= sel[(yy * ww + xx) * 4 + 3] / 255; wt[yy * ww + xx] = v; }
    fn(dd, ww, hh, wt, o, state); c.putImageData(img, x0, y0);
  };
  L.defTool(id, { name, key, hint, icon, brush: true, opts,
    down(p) { tg = L.target(name, { noText: true }); if (!tg) return false; if (tg.isMask) { L.hist.cancel(); L.toast('Select the layer (not its mask) to use this tool'); return false; } state = {}; L.pixelStroke = true; w.reset(); w.to(p, dab); L.redraw(); },
    move(p) { if (!L.pixelStroke) return; w.to(p, dab); L.redraw(); },
    up() { if (!L.pixelStroke) return; L.pixelStroke = false; L.hist.commit(); L.redraw(); },
  });
}
const RANGE = { k: 'range', label: 'Range', type: 'select', def: 'mid', opts: [['shadows', 'Shadows'], ['mid', 'Midtones'], ['high', 'Highlights']] };
const rangeW = (l, r) => r === 'shadows' ? (1 - l) * (1 - l) : r === 'high' ? l * l : 1 - Math.abs(2 * l - 1) * 0.7;
const tone = sign => (d, w, h, wt, o) => { const e = o.exp / 100 * 0.22; for (let i = 0, p = 0; i < wt.length; i++, p += 4) { if (!wt[i]) continue; const l = (d[p] * 0.2126 + d[p + 1] * 0.7152 + d[p + 2] * 0.0722) / 255, k = wt[i] * e * rangeW(l, o.range);
  for (let c = 0; c < 3; c++) d[p + c] = sign > 0 ? d[p + c] + (255 - d[p + c]) * k * 0.9 + d[p + c] * k * 0.3 : d[p + c] * (1 - k); } };
localTool('dodge', 'Dodge', 'o', 'Lighten the areas you paint over (great for brightening eyes or faces).', 'dodge', [...BR(80, 0), RANGE, { k: 'exp', label: 'Exposure', min: 1, max: 100, def: 30, unit: '%' }], tone(1));
localTool('burn', 'Burn', '', 'Darken the areas you paint over.', 'burn', [...BR(80, 0), RANGE, { k: 'exp', label: 'Exposure', min: 1, max: 100, def: 30, unit: '%' }], tone(-1));
localTool('sponge', 'Sponge', '', 'Make colours more or less intense where you paint.', 'sponge', [...BR(80, 0), { k: 'mode', label: 'Mode', type: 'select', def: 'sat', opts: [['sat', 'Saturate'], ['desat', 'Desaturate']] }, { k: 'exp', label: 'Flow', min: 1, max: 100, def: 40, unit: '%' }],
  (d, w, h, wt, o) => { const e = o.exp / 100 * 0.3 * (o.mode === 'sat' ? 1 : -1); for (let i = 0, p = 0; i < wt.length; i++, p += 4) { if (!wt[i]) continue; const l = d[p] * 0.2126 + d[p + 1] * 0.7152 + d[p + 2] * 0.0722, k = 1 + e * wt[i]; for (let c = 0; c < 3; c++) d[p + c] = l + (d[p + c] - l) * k; } });
const conv = sharpen => (d, w, h, wt, o) => { const src = new Uint8ClampedArray(d), k = o.exp / 100;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!wt[i]) continue; const p = i * 4;
    for (let c = 0; c < 4; c++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; s += src[(yy * w + xx) * 4 + c]; n++; } }
      const bl = s / n; d[p + c] = sharpen ? (c === 3 ? src[p + c] : src[p + c] + (src[p + c] - bl) * k * wt[i] * 1.5) : src[p + c] + (bl - src[p + c]) * k * wt[i]; } } };
localTool('blurtool', 'Blur', '', 'Soften details where you paint.', 'drop', [...BR(60, 0), { k: 'exp', label: 'Strength', min: 1, max: 100, def: 60, unit: '%' }], conv(false));
localTool('sharpentool', 'Sharpen', '', 'Increase crispness where you paint.', 'tri', [...BR(60, 0), { k: 'exp', label: 'Strength', min: 1, max: 100, def: 40, unit: '%' }], conv(true));
localTool('smudge', 'Smudge', '', 'Drag to smear pixels like wet paint.', 'finger', [...BR(40, 30), { k: 'exp', label: 'Strength', min: 1, max: 100, def: 60, unit: '%' }],
  (d, w, h, wt, o, st) => { if (!st.c || st.c.length !== d.length) { st.c = new Float32Array(d); return; } const k = o.exp / 100; for (let i = 0, p = 0; i < wt.length; i++, p += 4) { const m = wt[i] * k; for (let c = 0; c < 4; c++) { const v = d[p + c] + (st.c[p + c] - d[p + c]) * m; st.c[p + c] = st.c[p + c] * k + d[p + c] * (1 - k); d[p + c] = v; } } });

/* ---------- gradient & paint bucket ---------- */
{ let a = null, b = null;
  L.defTool('gradient', { name: 'Gradient', key: 'g', icon: 'gradient', hint: 'Drag to fill the layer (or selection) with a smooth blend of colours.',
    opts: [{ k: 'preset', label: 'Gradient', type: 'select', def: 'fgbg', opts: L.GRADS }, { k: 'shape', label: 'Type', type: 'select', def: 'linear', opts: [['linear', 'Linear'], ['radial', 'Radial'], ['angle', 'Angle'], ['reflected', 'Reflected']] }, { k: 'rev', label: 'Reverse', type: 'check', def: false }, { k: 'opacity', label: 'Opacity', min: 1, max: 100, def: 100, unit: '%' }, { k: 'blend', label: 'Mode', type: 'select', def: 'source-over', opts: L.BLENDS.filter(Boolean) }],
    down(p) { a = b = { x: p.x, y: p.y }; },
    move(p, e) { if (!a) return; b = { x: p.x, y: p.y }; if (e.shiftKey) { const an = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * Math.PI / 4, dist = Math.hypot(b.x - a.x, b.y - a.y); b = { x: a.x + Math.cos(an) * dist, y: a.y + Math.sin(an) * dist }; } L.drawOverlay(); },
    up() { if (!a) return; const A = a, B = b; a = b = null; L.drawOverlay(); if (Math.hypot(B.x - A.x, B.y - A.y) < 2) return;
      const o = O(), tg = L.target('Gradient'); if (!tg) return; const d = L.doc, s = L.strokeStart(tg, { opacity: o.opacity / 100, blend: tg.isMask ? 'source-over' : o.blend }), c = s.ctx;
      let stops = L.gradStops(o.preset); if (o.rev) stops = stops.map(([t, col]) => [1 - t, col]);
      if (o.shape === 'reflected') stops = [...stops.map(([t, col]) => [0.5 - t / 2, col]), ...stops.map(([t, col]) => [0.5 + t / 2, col])];
      let g; const dist = Math.hypot(B.x - A.x, B.y - A.y);
      if (o.shape === 'linear') g = c.createLinearGradient(A.x, A.y, B.x, B.y);
      else if (o.shape === 'reflected') g = c.createLinearGradient(2 * A.x - B.x, 2 * A.y - B.y, B.x, B.y);
      else if (o.shape === 'radial') g = c.createRadialGradient(A.x, A.y, 0, A.x, A.y, dist);
      else g = c.createConicGradient(Math.atan2(B.y - A.y, B.x - A.x), A.x, A.y);
      for (const [t, col] of stops) g.addColorStop(L.clamp(t, 0, 1), col);
      if (tg.isMask) { /* on masks a gradient sets visibility: light = visible */ c.fillStyle = '#000'; c.fillRect(0, 0, d.w, d.h); c.globalCompositeOperation = 'destination-in'; }
      c.fillStyle = g; c.fillRect(0, 0, d.w, d.h); c.globalCompositeOperation = 'source-over';
      if (tg.isMask) { const img = c.getImageData(0, 0, d.w, d.h), dd = img.data; /* luminance of gradient → alpha */
        const t = L.mk(d.w, d.h), tc = L.cx(t, { willReadFrequently: true }); tc.fillStyle = g; tc.fillRect(0, 0, d.w, d.h); const gd = tc.getImageData(0, 0, d.w, d.h).data;
        for (let i = 0; i < dd.length; i += 4) { dd[i] = dd[i + 1] = dd[i + 2] = 0; dd[i + 3] = (gd[i] * 54 + gd[i + 1] * 183 + gd[i + 2] * 19) >> 8; } c.putImageData(img, 0, 0);
        L.hist.touch(tg.cv, 0, 0, tg.cv.width, tg.cv.height); const mc = L.cx(tg.cv); if (!d.sel) mc.clearRect(-tg.ox, -tg.oy, d.w, d.h); else { mc.save(); mc.globalCompositeOperation = 'destination-out'; mc.drawImage(d.sel, -tg.ox, -tg.oy); mc.restore(); } }
      L.strokeBox(0, 0, d.w, d.h); L.strokeCommit(tg); },
    overlay(c) { if (!a) return; const [x0, y0] = L.toView(a.x, a.y), [x1, y1] = L.toView(b.x, b.y); c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.lineWidth = 1; c.strokeStyle = '#fff'; c.stroke(); },
  }); }

L.defTool('bucket', { name: 'Paint Bucket', key: '', icon: 'bucket', hint: 'Click to fill an area of similar colour with the foreground colour.',
  opts: [{ k: 'tol', label: 'Tolerance', min: 0, max: 255, def: 32 }, { k: 'contig', label: 'Contiguous', type: 'check', def: true }, { k: 'all', label: 'Sample all layers', type: 'check', def: false }, { k: 'opacity', label: 'Opacity', min: 1, max: 100, def: 100, unit: '%' }],
  down(p) { const d = L.doc, x = Math.floor(p.x), y = Math.floor(p.y); if (x < 0 || y < 0 || x >= d.w || y >= d.h) return false; const o = O();
    const tg = L.target('Paint Bucket'); if (!tg) return false;
    const img = o.all ? L.flatData() : (() => { const t = L.mk(d.w, d.h), c = L.cx(t, { willReadFrequently: true }); c.drawImage(tg.cv, tg.ox, tg.oy); return c.getImageData(0, 0, d.w, d.h); })();
    const f = L.flood(img, x, y, o.tol, o.contig); const s = L.strokeStart(tg, { opacity: o.opacity / 100, erase: tg.isMask && lumOf(L.fg) < 0.5 });
    if (f) { const b = f.b, out = new ImageData(b.w, b.h), u = new Uint32Array(out.data.buffer), [r, g, bl] = tg.isMask ? [0, 0, 0] : L.hexToRgb(L.fg), col = (255 << 24 | bl << 16 | g << 8 | r) >>> 0;
      for (let yy = 0; yy < b.h; yy++) { let i = (b.y + yy) * d.w + b.x, k = yy * b.w; for (let xx = 0; xx < b.w; xx++, i++, k++) if (f.mask[i]) u[k] = col; }
      s.ctx.putImageData(out, b.x, b.y); L.strokeBox(b.x, b.y, b.w, b.h); }
    L.strokeCommit(tg); return false; },
});

/* ---------- selection tools ---------- */
const SELMODE = { k: 'mode', label: 'Mode', type: 'select', def: 'new', opts: [['new', 'New selection'], ['add', 'Add to (Shift)'], ['sub', 'Subtract (Option)'], ['int', 'Intersect']] };
const FEATHER = { k: 'feather', label: 'Feather', min: 0, max: 250, def: 0, unit: 'px' };
function marquee(id, name, key, ell, icon) {
  let a = null, b = null, mode, moved;
  const rect = e => { let x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y); const o = O();
    let ratio = o.ratio === 'sq' ? 1 : 0; if (e && e.shiftKey && mode === 'new') ratio = 1;
    if (ratio) { const s = Math.max(w, h); w = h = s; if (b.x < a.x) x = a.x - s; if (b.y < a.y) y = a.y - s; }
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }; };
  let cur;
  L.defTool(id, { name, key, icon, hint: ell ? 'Drag to select an oval area. Hold Shift for a perfect circle.' : 'Drag to select a rectangular area. Edits, fills and filters then only affect the selection.',
    opts: [SELMODE, FEATHER, { k: 'ratio', label: 'Shape', type: 'select', def: 'free', opts: [['free', 'Free'], ['sq', ell ? 'Circle' : 'Square']] }],
    down(p, e) { a = b = { x: p.x, y: p.y }; mode = modMode(e); moved = false; cur = null; },
    move(p, e) { if (!a) return; b = { x: p.x, y: p.y }; moved = true; cur = rect(e); L.status(`${cur.w} × ${cur.h} px`); L.drawOverlay(); },
    up(p, e) { if (!a) return; const r = cur; a = null; cur = null; L.drawOverlay();
      if (!moved || !r || r.w < 1 || r.h < 1) { if (mode === 'new') L.deselect(); return; }
      L.selShape(name, mode, c => { if (ell) { c.beginPath(); c.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 6.2832); c.fill(); } else c.fillRect(r.x, r.y, r.w, r.h); }, O().feather, r); },
    overlay(c) { if (!cur) return; const [x, y] = L.toView(cur.x, cur.y), w = cur.w * L.doc.zoom, h = cur.h * L.doc.zoom; c.lineWidth = 1; c.setLineDash([4, 4]);
      for (const [col, off] of [['#fff', 0], ['#000', 4]]) { c.strokeStyle = col; c.lineDashOffset = off; c.beginPath(); if (ell) c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 6.2832); else c.rect(x + .5, y + .5, w, h); c.stroke(); } c.setLineDash([]); },
  });
}
marquee('marquee', 'Rectangular Marquee', 'm', false, 'rect');
marquee('ellipse', 'Elliptical Marquee', '', true, 'ellipse');

const pathOverlay = (c, pts, close, extra) => { if (!pts || !pts.length) return; c.lineWidth = 1; c.setLineDash([4, 4]);
  for (const [col, off] of [['#fff', 0], ['#000', 4]]) { c.strokeStyle = col; c.lineDashOffset = off; c.beginPath(); pts.forEach((p, i) => { const [x, y] = L.toView(p.x, p.y); i ? c.lineTo(x, y) : c.moveTo(x, y); }); if (extra) { const [x, y] = L.toView(extra.x, extra.y); c.lineTo(x, y); } if (close) c.closePath(); c.stroke(); } c.setLineDash([]); };
const fillPath = (name, mode, pts, feather) => { if (pts.length < 3) return; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  L.selShape(name, mode, c => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.closePath(); c.fill(); }, feather, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); };
{ let pts = null, mode;
  L.defTool('lasso', { name: 'Lasso', key: 'l', icon: 'lasso', hint: 'Draw freehand around something to select it.', opts: [SELMODE, FEATHER],
    down(p, e) { pts = [{ x: p.x, y: p.y }]; mode = modMode(e); },
    move(p) { if (!pts) return; pts.push({ x: p.x, y: p.y }); L.drawOverlay(); },
    up() { if (!pts) return; const q = pts; pts = null; L.drawOverlay(); if (q.length < 3) { if (mode === 'new') L.deselect(); return; } fillPath('Lasso', mode, q, O().feather); },
    overlay(c) { pathOverlay(c, pts, false); } }); }
{ let pts = null, mode;
  const finish = () => { const q = pts; pts = null; L.drawOverlay(); if (q && q.length >= 3) fillPath('Polygonal Lasso', mode, q, O().feather); };
  L.defTool('polylasso', { name: 'Polygonal Lasso', key: '', icon: 'poly', hint: 'Click point-to-point to select with straight edges. Double-click or press Enter to finish, Esc to cancel.', opts: [SELMODE, FEATHER],
    down(p, e) { if (!pts) { pts = [{ x: p.x, y: p.y }]; mode = modMode(e); } else { const f = pts[0]; if (pts.length > 2 && Math.hypot(p.x - f.x, p.y - f.y) * L.doc.zoom < 8) return finish(), false; pts.push({ x: p.x, y: p.y }); } L.drawOverlay(); return false; },
    dbl() { if (pts) finish(); },
    keydown(e) { if (!pts) return false; if (e.key === 'Enter') finish(); else if (e.key === 'Escape') { pts = null; L.drawOverlay(); } else if (e.key === 'Backspace' || e.key === 'Delete') { pts.pop(); if (!pts.length) pts = null; L.drawOverlay(); } else return false; return true; },
    hover() { if (pts) L.drawOverlay(); }, cancel() { pts = null; },
    overlay(c) { pathOverlay(c, pts, false, L.hover); } }); }

L.defTool('wand', { name: 'Magic Wand', key: 'w', icon: 'wand', hint: 'Click an area to select everything of a similar colour (e.g. a sky). Raise Tolerance to select more.',
  opts: [SELMODE, { k: 'tol', label: 'Tolerance', min: 0, max: 255, def: 32 }, { k: 'contig', label: 'Contiguous', type: 'check', def: true }, { k: 'all', label: 'Sample all layers', type: 'check', def: true }],
  down(p, e) { const d = L.doc, x = Math.floor(p.x), y = Math.floor(p.y), o = O(), mode = modMode(e); if (x < 0 || y < 0 || x >= d.w || y >= d.h) return false;
    const l = L.active(); const img = o.all || !l || !l.canvas ? L.flatData() : L.layerData(l); const f = L.flood(img, x, y, o.tol, o.contig);
    if (f) L.selFromMask(f.mask, d.w, d.h, f.b, 'Magic Wand', mode); return false; },
});
{ let img = null, mode, acc, w = walker(() => O().size * 0.3), key;
  const dab = (x, y) => { const d = L.doc, o = O(), r = o.size / 2, cx = Math.round(x), cy = Math.round(y); if (cx < 0 || cy < 0 || cx >= d.w || cy >= d.h) return;
    const R = Math.round(r * 2.5), box = { x0: Math.max(0, cx - R), y0: Math.max(0, cy - R), x1: Math.min(d.w - 1, cx + R), y1: Math.min(d.h - 1, cy + R) };
    const f = L.flood(img, cx, cy, o.tol, true, box); const c = L.cx(acc); c.globalCompositeOperation = mode === 'sub' ? 'destination-out' : 'source-over';
    c.beginPath(); c.arc(x, y, r * 0.5, 0, 6.2832); c.fill();
    if (f) { const b = f.b, out = new ImageData(b.w, b.h), u = new Uint32Array(out.data.buffer); for (let yy = 0; yy < b.h; yy++) { let i = (b.y + yy) * d.w + b.x, k = yy * b.w; for (let xx = 0; xx < b.w; xx++, i++, k++) if (f.mask[i]) u[k] = 0xff000000; }
      const t = L.mk(b.w, b.h); L.cx(t).putImageData(out, 0, 0); c.drawImage(t, b.x, b.y); }
    bcacheDel(acc); L.doc.sel = acc; L.emit('sel'); };
  const bcacheDel = cv => bcache.delete(cv);
  L.defTool('quick', { name: 'Quick Selection', key: '', icon: 'quick', brush: true, hint: 'Paint over an object and the selection grows to its edges. Hold Option (Alt) to remove areas.',
    opts: [{ k: 'size', label: 'Size', min: 4, max: 800, def: 60, unit: 'px', log: true }, { k: 'tol', label: 'Edge sensitivity', min: 4, max: 120, def: 28 }],
    down(p, e) { const d = L.doc; mode = e.altKey ? 'sub' : 'add'; const k = d.id + ':' + d.undo.length + ':' + d.w; if (!img || key !== k) { img = L.flatData(); key = k; }
      L.hist.begin('Quick Selection'); acc = d.sel ? L.copyCanvas(d.sel) : L.mk(d.w, d.h); w.reset(); w.to(p, dab); },
    move(p) { if (!acc) return; w.to(p, dab); },
    up() { if (!acc) return; const d = L.doc; bcacheDel(acc); if (!L.selBounds(acc)) d.sel = null; acc = null; L.hist.commit(); key = d.id + ':' + d.undo.length + ':' + d.w; L.emit('sel'); },
  }); }

L.BRDEF = BR;
})();
