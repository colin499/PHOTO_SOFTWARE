'use strict';
/* Lumen — edit / layer / image / filter operations */
(() => {
const L = window.L, G = L.GL, FX = L.FX;
const need = () => { if (!L.doc) { L.toast('Open a photo first (File ▸ Open)'); return false; } return true; };

/* ---------- clipboard ---------- */
L.copy = (merged, cut) => {
  if (!need()) return; const d = L.doc, l = L.active(); if (!merged && (!l || !l.canvas)) return L.toast('Select a layer with pixels to copy');
  const b = L.selBounds() || (merged ? { x: 0, y: 0, w: d.w, h: d.h } : { x: l.x, y: l.y, w: l.canvas.width, h: l.canvas.height });
  const cv = L.mk(b.w, b.h), c = L.cx(cv);
  if (merged) c.drawImage(L.flatten(), -b.x, -b.y); else c.drawImage(l.canvas, l.x - b.x, l.y - b.y);
  if (d.sel) { c.globalCompositeOperation = 'destination-in'; c.drawImage(d.sel, -b.x, -b.y); }
  L.clip = { canvas: cv, x: b.x, y: b.y, own: true };
  try { cv.toBlob(bl => { if (bl && navigator.clipboard && window.ClipboardItem) navigator.clipboard.write([new ClipboardItem({ 'image/png': bl })]).catch(() => {}); }); } catch (e) { /* ignore */ }
  if (cut) L.clear('Cut'); else L.toast('Copied');
};
L.pasteCanvas = (cv, x, y, name = 'Pasted layer') => {
  const d = L.doc; if (x == null || x + cv.width <= 0 || y + cv.height <= 0 || x >= d.w || y >= d.h) { x = Math.round((d.w - cv.width) / 2); y = Math.round((d.h - cv.height) / 2); }
  L.edit('Paste', () => { L.addLayer(L.newLayer({ name, canvas: cv, x, y })); d.sel = null; });
};
L.paste = () => { if (!L.clip) return L.toast('Nothing to paste yet. Copy something first (⌘C).'); if (!L.doc) return L.newDocFromCanvas(L.copyCanvas(L.clip.canvas), 'Pasted'); L.pasteCanvas(L.copyCanvas(L.clip.canvas), L.clip.x, L.clip.y); };
L.clear = (name = 'Clear') => {
  if (!need()) return; const d = L.doc; if (!d.sel) return L.toast('Make a selection first, then press Delete to erase it.');
  const tg = L.target(name); if (!tg) return; const b = L.selBounds(), c = L.cx(tg.cv);
  L.hist.touch(tg.cv, b.x - tg.ox, b.y - tg.oy, b.w, b.h); c.save(); c.globalCompositeOperation = 'destination-out'; c.drawImage(d.sel, -tg.ox, -tg.oy); c.restore(); L.hist.commit(); L.redraw();
};
L.fill = (color, opacity = 1, blend = 'source-over', name = 'Fill') => {
  if (!need()) return; const d = L.doc, tg = L.target(name); if (!tg) return;
  const lum = (() => { const [r, g, b] = L.hexToRgb(color); return (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255; })();
  const s = L.strokeStart(tg, { opacity: tg.isMask ? 1 : opacity, blend: tg.isMask ? 'source-over' : blend, erase: tg.isMask && lum < 0.5 });
  s.ctx.fillStyle = tg.isMask ? '#000' : color; s.ctx.fillRect(0, 0, d.w, d.h); L.strokeBox(0, 0, d.w, d.h); L.strokeCommit(tg);
};
L.contentFill = () => {
  if (!need()) return; const d = L.doc; if (!d.sel) return L.toast('Select the object you want to remove first (Lasso tool works well), then run this again.');
  L.busy('Filling from surroundings…', async () => { const tg = L.target('Content-Aware Fill', { noText: true }); if (!tg) return; if (tg.isMask) { L.hist.cancel(); return L.toast('Select the layer, not its mask.'); }
    let m = d.sel; if (G.ok) m = G.applyCopy(d.sel, 'selgrow', { r: 3 }); L.heal(tg, m, L.selBounds(m), null, null, 2.5e6); L.hist.commit(); L.redraw(); });
};
L.strokeSel = (width, color, pos) => {
  const d = L.doc; if (!d.sel) return L.toast('Make a selection first.'); const tg = L.target('Stroke'); if (!tg) return;
  const band = G.applyCopy(d.sel, 'selborder', { r: width, pos }), bc = L.cx(band); bc.globalCompositeOperation = 'source-in'; bc.fillStyle = color; bc.fillRect(0, 0, d.w, d.h);
  L.hist.touch(tg.cv, 0, 0, tg.cv.width, tg.cv.height); L.cx(tg.cv).drawImage(band, -tg.ox, -tg.oy); L.hist.commit(); L.redraw();
};

/* ---------- layers ---------- */
L.newDocFromCanvas = (cv, name, extra) => { const d = L.newDoc(name || 'Untitled', cv.width, cv.height); d.layers.push(L.newLayer(Object.assign({ name: 'Background', canvas: cv }, extra))); d.activeId = d.layers[0].id; L.addDoc(d); return d; };
L.layerNew = () => { if (!need()) return; L.edit('New Layer', () => L.addLayer(L.newLayer({ name: 'Layer ' + (L.doc.layers.length + 1), canvas: L.mk(1, 1) }))); };
L.layerDup = () => { if (!need()) return; const d = L.doc, l = L.active(); if (!l) return;
  if (d.sel && l.type === 'raster' && l.canvas) { const b = L.selBounds(), cv = L.mk(b.w, b.h), c = L.cx(cv); c.drawImage(l.canvas, l.x - b.x, l.y - b.y); c.globalCompositeOperation = 'destination-in'; c.drawImage(d.sel, -b.x, -b.y);
    return L.edit('Layer via Copy', () => { L.addLayer(L.newLayer({ name: l.name + ' copy', canvas: cv, x: b.x, y: b.y })); d.sel = null; }); }
  L.edit('Duplicate Layer', () => L.addLayer(L.newLayer({ ...l, id: L.uid(), name: l.name + ' copy', canvas: l.canvas && L.copyCanvas(l.canvas), mask: l.mask && L.copyCanvas(l.mask) }))); };
L.layerDel = () => { if (!need()) return; const d = L.doc, i = L.layerIndex(d.activeId); if (i < 0) return; if (d.layers.length < 2) return L.toast('A document needs at least one layer.');
  L.edit('Delete Layer', () => { d.layers.splice(i, 1); d.activeId = d.layers[Math.max(0, i - 1)].id; d.editMask = false; }); };
L.layerMove = (id, to) => { const d = L.doc, i = L.layerIndex(id); if (i < 0) return; to = L.clamp(to, 0, d.layers.length - 1); if (to === i) return; L.edit('Reorder Layers', () => { const [l] = d.layers.splice(i, 1); d.layers.splice(to, 0, l); }); };
L.layerArrange = dir => { if (!need()) return; const d = L.doc, i = L.layerIndex(d.activeId); L.layerMove(d.activeId, dir === 'top' ? d.layers.length - 1 : dir === 'bottom' ? 0 : i + dir); };
L.layerProp = (name, fn, id) => { const l = id ? L.doc.layers.find(q => q.id === id) : L.active(); if (!l) return; L.edit(name, () => fn(l)); };
const mergeInto = (name, layers, keep) => {
  const d = L.doc; let x0 = 0, y0 = 0, x1 = d.w, y1 = d.h;
  for (const l of layers) if (l.canvas) { x0 = Math.min(x0, l.x); y0 = Math.min(y0, l.y); x1 = Math.max(x1, l.x + l.canvas.width); y1 = Math.max(y1, l.y + l.canvas.height); }
  const fake = { w: x1 - x0, h: y1 - y0, layers: layers.map((l, i) => ({ ...l, x: l.x - x0, y: l.y - y0, mx: l.mx - x0, my: l.my - y0, ...(i === 0 && keep ? { opacity: 1, blend: 'source-over' } : {}) })) };
  const cv = L.copyCanvas(L.renderDoc(fake, {}, fake.w, fake.h, [1, 0, 0, 1, 0, 0], { clean: true }));
  return L.newLayer({ name, canvas: cv, x: x0, y: y0, ...(keep ? { opacity: layers[0].opacity, blend: layers[0].blend } : {}) });
};
L.mergeDown = () => { if (!need()) return; const d = L.doc, i = L.layerIndex(d.activeId); if (i < 1) return L.toast('There is no layer below to merge into.'); const top = d.layers[i], bot = d.layers[i - 1];
  if (bot.type === 'adjust') return L.toast('Cannot merge into an adjustment layer.'); if (!top.visible || !bot.visible) return L.toast('Both layers must be visible to merge.');
  L.edit('Merge Down', () => { const m = mergeInto(bot.name, [bot, top], true); d.layers.splice(i - 1, 2, m); d.activeId = m.id; d.editMask = false; }); };
L.mergeVisible = () => { if (!need()) return; const d = L.doc, vis = d.layers.filter(l => l.visible); if (vis.length < 2) return; L.edit('Merge Visible', () => { const m = mergeInto('Merged', vis, false), i = d.layers.indexOf(vis[0]); d.layers = d.layers.filter(l => !l.visible); d.layers.splice(Math.min(i, d.layers.length), 0, m); d.activeId = m.id; d.editMask = false; }); };
L.flattenImage = () => { if (!need()) return; const d = L.doc; L.edit('Flatten Image', () => { const cv = L.copyCanvas(L.flatten()); const l = L.newLayer({ name: 'Background', canvas: cv }); d.layers = [l]; d.activeId = l.id; d.editMask = false; }); };
L.stampVisible = () => { if (!need()) return; const d = L.doc; L.edit('Stamp Visible', () => { const cv = L.copyCanvas(L.flatten()); d.layers.push(L.newLayer({ name: 'Merged copy', canvas: cv })); d.activeId = d.layers[d.layers.length - 1].id; }); };
L.rasterize = () => { const l = L.active(); if (!l || l.type !== 'text') return L.toast('Only text layers need rasterizing.'); L.edit('Rasterize', () => { l.type = 'raster'; l.text = null; }); };
L.maskAdd = mode => { if (!need()) return; const d = L.doc, l = L.active(); if (!l) return; if (l.mask) return L.toast('This layer already has a mask.');
  L.edit('Add Layer Mask', () => { const m = L.mk(d.w, d.h), c = L.cx(m); if (mode === 'sel' && d.sel) { c.drawImage(d.sel, 0, 0); d.sel = null; } else if (mode !== 'hide') c.fillRect(0, 0, d.w, d.h); l.mask = m; l.mx = l.my = 0; l.maskOn = true; d.editMask = true; }); };
L.maskDel = () => { const l = L.active(); if (l && l.mask) L.edit('Delete Layer Mask', () => { l.mask = null; L.doc.editMask = false; }); };
L.maskInvert = () => { const l = L.active(); if (!l || !l.mask) return; L.edit('Invert Mask', () => { const d = L.doc; L.ensureCover(l); const n = L.mk(l.mask.width, l.mask.height), c = L.cx(n); c.fillRect(0, 0, n.width, n.height); c.globalCompositeOperation = 'destination-out'; c.drawImage(l.mask, 0, 0); l.mask = n; }); };
L.maskApply = () => { const l = L.active(); if (!l || !l.mask || !l.canvas) return; L.edit('Apply Layer Mask', () => { const m = mergeInto(l.name, [{ ...l, opacity: 1, blend: 'source-over', fx: null }], false); l.canvas = m.canvas; l.x = m.x; l.y = m.y; l.mask = null; if (l.type === 'text') { l.type = 'raster'; l.text = null; } L.doc.editMask = false; }); };
L.selFromLayer = () => { const d = L.doc, l = L.active(); if (!l) return; const src = d.editMask && l.mask ? [l.mask, l.mx, l.my] : l.canvas ? [l.canvas, l.x, l.y] : null; if (!src) return; L.selOp('Load Selection', () => { const s = L.mk(d.w, d.h), c = L.cx(s); c.drawImage(src[0], src[1], src[2]); c.globalCompositeOperation = 'source-in'; c.fillRect(0, 0, d.w, d.h); return s; }); };
L.addAdjust = id => { if (!need()) return; const d = L.doc; if (!G.ok) return L.toast('Adjustment layers need WebGL2, which is not available.');
  L.edit('New ' + FX[id].name + ' Layer', () => { const l = L.newLayer({ type: 'adjust', name: FX[id].name, adj: { type: id, params: L.fxDefaults(id) } }); if (d.sel) { l.mask = L.copyCanvas(d.sel); d.sel = null; } L.addLayer(l); }); };

/* ---------- whole-image geometry ---------- */
L.xformDoc = (name, A, nw, nh, scaleOnly) => {
  if (!need()) return; const d = L.doc; L.cancelModes();
  const bbox = (x, y, w, h) => { const ps = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([u, v]) => A.transformPoint({ x: u, y: v })); const x0 = Math.round(Math.min(...ps.map(p => p.x))), y0 = Math.round(Math.min(...ps.map(p => p.y))), x1 = Math.round(Math.max(...ps.map(p => p.x))), y1 = Math.round(Math.max(...ps.map(p => p.y))); return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }; };
  const tf = (cv, x, y, fill) => { const b = bbox(x, y, cv.width, cv.height), n = L.mk(b.w, b.h), c = L.cx(n); if (fill) c.fillRect(0, 0, b.w, b.h); c.setTransform(1, 0, 0, 1, -b.x, -b.y); c.transform(A.a, A.b, A.c, A.d, A.e, A.f); c.imageSmoothingQuality = 'high'; if (fill) c.clearRect(x, y, cv.width, cv.height); c.drawImage(cv, x, y); return { n, b }; };
  L.edit(name, () => {
    for (const l of d.layers) {
      if (l.type === 'text' && scaleOnly) { const p = A.transformPoint({ x: l.text.x, y: l.text.y }); l.text = { ...l.text, x: p.x, y: p.y, size: Math.max(1, l.text.size * A.d) }; L.renderText(l); }
      else if (l.canvas) { const r = tf(l.canvas, l.x, l.y); l.canvas = r.n; l.x = r.b.x; l.y = r.b.y; if (l.type === 'text') { l.type = 'raster'; l.text = null; } l.raw = null; }
      if (l.mask) { const r = tf(l.mask, l.mx, l.my, true); l.mask = r.n; l.mx = r.b.x; l.my = r.b.y; }
    }
    if (d.sel) { const s = L.mk(nw, nh), c = L.cx(s); c.setTransform(A.a, A.b, A.c, A.d, A.e, A.f); c.drawImage(d.sel, 0, 0); d.sel = L.selBounds(s) ? s : null; }
    d.w = nw; d.h = nh;
  });
  L.fit(); L.emit('docs');
};
L.rotateDoc = deg => { if (!need()) return; const d = L.doc; const A = deg === 180 ? new DOMMatrix().translate(d.w, d.h).rotate(180) : deg === 90 ? new DOMMatrix().translate(d.h, 0).rotate(90) : new DOMMatrix().translate(0, d.w).rotate(-90);
  L.xformDoc('Rotate ' + deg + '°', A, deg === 180 ? d.w : d.h, deg === 180 ? d.h : d.w); };
L.flipDoc = horiz => { if (!need()) return; const d = L.doc; L.xformDoc(horiz ? 'Flip Horizontal' : 'Flip Vertical', horiz ? new DOMMatrix([-1, 0, 0, 1, d.w, 0]) : new DOMMatrix([1, 0, 0, -1, 0, d.h]), d.w, d.h); };
L.resizeDoc = (w, h) => { const d = L.doc; w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); if (w === d.w && h === d.h) return; L.xformDoc('Image Size', new DOMMatrix([w / d.w, 0, 0, h / d.h, 0, 0]), w, h, true); };
L.canvasSize = (w, h, ax, ay) => { const d = L.doc; w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const dx = Math.round((w - d.w) * ax), dy = Math.round((h - d.h) * ay); L.cancelModes();
  L.edit('Canvas Size', () => { for (const l of d.layers) { l.x += dx; l.y += dy; l.mx += dx; l.my += dy; if (l.text) l.text = { ...l.text, x: l.text.x + dx, y: l.text.y + dy }; }
    if (d.sel) { const s = L.mk(w, h); L.cx(s).drawImage(d.sel, dx, dy); d.sel = L.selBounds(s) ? s : null; } d.w = w; d.h = h; }); L.fit(); L.emit('docs'); };
L.cropToSel = () => { if (!need()) return; const d = L.doc, b = L.selBounds(); if (!b) return L.toast('Make a selection first, or use the Crop tool (C).'); L.cancelModes();
  L.edit('Crop', () => { for (const l of d.layers) { l.x -= b.x; l.y -= b.y; l.mx -= b.x; l.my -= b.y; if (l.text) l.text = { ...l.text, x: l.text.x - b.x, y: l.text.y - b.y }; } d.sel = null; d.w = b.w; d.h = b.h; }); L.fit(); L.emit('docs'); };
L.layerFlip = horiz => { const l = L.active(); if (!l || !l.canvas || l.locked) return; L.edit(horiz ? 'Flip Layer Horizontal' : 'Flip Layer Vertical', () => { const n = L.mk(l.canvas.width, l.canvas.height), c = L.cx(n); c.setTransform(horiz ? -1 : 1, 0, 0, horiz ? 1 : -1, horiz ? n.width : 0, horiz ? 0 : n.height); c.drawImage(l.canvas, 0, 0); l.canvas = n; if (l.type === 'text') { l.type = 'raster'; l.text = null; } l.raw = null; }); };

/* ---------- filters & adjustments ---------- */
L.fxCheck = () => { if (!need()) return null; const l = L.active(); if (!G.ok) { L.toast('Filters need WebGL2, which is not available in this browser.'); return null; }
  if (!l || l.type === 'adjust' || !l.canvas) { L.toast('Select a photo layer (not an adjustment layer) to apply this to.'); return null; } if (l.locked) { L.toast('This layer is locked.'); return null; } if (L.doc.editMask && l.mask) { L.doc.editMask = false; L.emit('layers'); } return l; };
L.applyFx = (id, params, name) => {
  const d = L.doc; if (!L.fxCheck()) return; const tg = L.target(name || FX[id].name); if (!tg) return;
  try {
    let res = G.applyCopy(tg.cv, id, params, 1);
    if (d.sel) { const n = L.copyCanvas(tg.cv), c = L.cx(n), rc = L.cx(res); c.globalCompositeOperation = 'destination-out'; c.drawImage(d.sel, -tg.ox, -tg.oy); rc.globalCompositeOperation = 'destination-in'; rc.drawImage(d.sel, -tg.ox, -tg.oy); c.globalCompositeOperation = 'lighter'; c.drawImage(res, 0, 0); res = n; }
    tg.l.canvas = res; L.hist.commit(); L.lastFilter = { id, params }; L.redraw();
  } catch (e) { L.hist.cancel(); console.error(e); L.toast('Could not apply: ' + e.message, 6000); }
};
L.auto = mode => { const l = L.fxCheck(); if (!l) return; L.applyFx('levels', L.autoLevels(l.canvas, mode), { tone: 'Auto Tone', contrast: 'Auto Contrast', color: 'Auto Color' }[mode]); };
L.colorRange = fuzz => { const d = L.doc, img = L.flatData(), dd = img.data, [r, g, b] = L.hexToRgb(L.fg), out = new ImageData(d.w, d.h), o = out.data, f = Math.max(1, fuzz) * 1.6;
  for (let i = 0; i < dd.length; i += 4) { const dist = Math.sqrt((dd[i] - r) ** 2 + (dd[i + 1] - g) ** 2 + (dd[i + 2] - b) ** 2); o[i + 3] = dist >= f ? 0 : dist < f * 0.5 ? 255 : 255 * (1 - (dist - f * 0.5) / (f * 0.5)); }
  L.selOp('Color Range', () => { const s = L.mk(d.w, d.h); L.cx(s).putImageData(out, 0, 0); return s; }); };
L.selModify = (kind, r) => { const d = L.doc; if (!d || !d.sel) return L.toast('Make a selection first.'); if (!G.ok) return;
  L.selOp({ feather: 'Feather', grow: 'Expand', shrink: 'Contract', border: 'Border' }[kind], s => kind === 'feather' ? G.applyCopy(s, 'selfeather', { r }) : kind === 'border' ? G.applyCopy(s, 'selborder', { r, pos: 'center' }) : G.applyCopy(s, 'selgrow', { r: kind === 'grow' ? r : -r })); };
})();
