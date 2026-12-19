'use strict';
/* Lumen — pointer plumbing, move/transform/crop/text/shape/eyedropper/hand/zoom tools */
(() => {
const L = window.L;
const O = () => L.O[L.toolId];
const hs = 9; /* handle hit radius (view px) */
const handle = (c, x, y) => { c.fillStyle = '#fff'; c.strokeStyle = '#1473e6'; c.lineWidth = 1.5; c.beginPath(); c.rect(Math.round(x) - 4, Math.round(y) - 4, 8, 8); c.fill(); c.stroke(); };

/* ---------- move ---------- */
{ let mv = null;
  const pick = p => { const d = L.doc; for (let i = d.layers.length - 1; i >= 0; i--) { const l = d.layers[i]; if (!l.visible || !l.canvas || l.locked) continue; const x = Math.floor(p.x - l.x), y = Math.floor(p.y - l.y); if (x < 0 || y < 0 || x >= l.canvas.width || y >= l.canvas.height) continue;
    const t = L.mk(1, 1), c = L.cx(t, { willReadFrequently: true }); c.drawImage(l.canvas, -x, -y); if (c.getImageData(0, 0, 1, 1).data[3] > 10) return l; } return null; };
  L.defTool('move', { name: 'Move', key: 'v', icon: 'move', hint: 'Drag to move the selected layer (or the selected pixels). Arrow keys nudge by 1 px, Shift+arrow by 10.',
    opts: [{ k: 'auto', label: 'Auto-select layer under cursor', type: 'check', def: false }],
    down(p) { const d = L.doc; if (O().auto && !d.sel) { const l = pick(p); if (l && l.id !== d.activeId) { d.activeId = l.id; d.editMask = false; L.emit('layers'); } }
      const l = L.active(); if (!l) return false; if (l.locked) { L.toast('This layer is locked. Click the lock in the Layers panel to unlock it.'); return false; }
      if (d.sel && l.type === 'raster' && l.canvas) {
        L.hist.begin('Move Selection'); L.ensureCover(l); const b = L.selBounds();
        const piece = L.mk(b.w, b.h), pc = L.cx(piece); pc.drawImage(l.canvas, l.x - b.x, l.y - b.y); pc.globalCompositeOperation = 'destination-in'; pc.drawImage(d.sel, -b.x, -b.y);
        l.canvas = L.copyCanvas(l.canvas); const c = L.cx(l.canvas); c.globalCompositeOperation = 'destination-out'; c.drawImage(d.sel, -l.x, -l.y); c.globalCompositeOperation = 'source-over';
        mv = { float: true, piece, b, sx: p.x, sy: p.y, dx: 0, dy: 0 }; L.xf = { layerId: l.id, canvas: piece, m: [1, 0, 0, 1, b.x, b.y], under: l.canvas, move: true }; L.hideAnts = true;
      } else { L.hist.begin('Move'); mv = { sx: p.x, sy: p.y, dx: 0, dy: 0, ox: l.x, oy: l.y, omx: l.mx, omy: l.my, t: l.text }; } },
    move(p, e) { if (!mv) return; const l = L.active(); let dx = Math.round(p.x - mv.sx), dy = Math.round(p.y - mv.sy); if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } mv.dx = dx; mv.dy = dy;
      if (mv.float) L.xf.m = [1, 0, 0, 1, mv.b.x + dx, mv.b.y + dy]; else { l.x = mv.ox + dx; l.y = mv.oy + dy; l.mx = mv.omx + dx; l.my = mv.omy + dy; if (mv.t) l.text = { ...mv.t, x: mv.t.x + dx, y: mv.t.y + dy }; }
      L.fastDraw(); },
    up() { if (!mv) return; const m = mv, d = L.doc, l = L.active(); mv = null;
      if (m.float) { L.cx(l.canvas).drawImage(m.piece, m.b.x + m.dx - l.x, m.b.y + m.dy - l.y); L.xf = null; L.hideAnts = false;
        if (m.dx || m.dy) { const s = L.mk(d.w, d.h); L.cx(s).drawImage(d.sel, m.dx, m.dy); d.sel = L.selBounds(s) ? s : null; } L.hist.commit(); L.emit('sel'); }
      else if (!m.dx && !m.dy) L.hist.cancel(); else L.hist.commit();
      L.redraw(); },
  });
  L.nudge = (dx, dy) => { const l = L.active(); if (!l || l.locked) return; L.edit('Nudge', () => { l.x += dx; l.y += dy; l.mx += dx; l.my += dy; if (l.text) l.text = { ...l.text, x: l.text.x + dx, y: l.text.y + dy }; }); };
}

/* ---------- free transform ---------- */
const XF = {};
const xfUpd = () => { const x = L.xf; const m = new DOMMatrix().translate(x.cx, x.cy).rotate(x.rot * 180 / Math.PI).scale(x.sx, x.sy).translate(-x.w / 2, -x.h / 2); x.m = [m.a, m.b, m.c, m.d, m.e, m.f]; };
const xfPts = () => { const x = L.xf, m = new DOMMatrix(x.m), P = (u, v) => { const q = m.transformPoint({ x: u * x.w, y: v * x.h }); return { x: q.x, y: q.y }; };
  return { tl: P(0, 0), tr: P(1, 0), br: P(1, 1), bl: P(0, 1), t: P(.5, 0), r: P(1, .5), b: P(.5, 1), l: P(0, .5) }; };
const HXY = { tl: [-1, -1], tr: [1, -1], br: [1, 1], bl: [-1, 1], t: [0, -1], r: [1, 0], b: [0, 1], l: [-1, 0] };
L.startTransform = () => {
  const d = L.doc, l = L.active(); if (!d || !l) return; if (L.xf) return;
  if (l.locked) return L.toast('This layer is locked.'); if (l.type === 'adjust' || !l.canvas) return L.toast('Select a layer with pixels or text to transform.');
  L.cancelModes(); L.hist.begin('Free Transform');
  let src, ox, oy, under = null, float = false;
  if (d.sel && l.type === 'raster') { L.ensureCover(l); const b = L.selBounds(); src = L.mk(b.w, b.h); const pc = L.cx(src); pc.drawImage(l.canvas, l.x - b.x, l.y - b.y); pc.globalCompositeOperation = 'destination-in'; pc.drawImage(d.sel, -b.x, -b.y);
    l.canvas = L.copyCanvas(l.canvas); const c = L.cx(l.canvas); c.globalCompositeOperation = 'destination-out'; c.drawImage(d.sel, -l.x, -l.y); c.globalCompositeOperation = 'source-over'; under = l.canvas; ox = b.x; oy = b.y; float = true; }
  else { const b = L.selBounds(l.canvas); if (!b) { L.hist.cancel(); return L.toast('This layer is empty.'); }
    if (b.w < l.canvas.width || b.h < l.canvas.height) { src = L.mk(b.w, b.h); L.cx(src).drawImage(l.canvas, -b.x, -b.y); ox = l.x + b.x; oy = l.y + b.y; } else { src = l.canvas; ox = l.x; oy = l.y; } }
  L.xf = { layerId: l.id, canvas: src, under, float, ox, oy, w: src.width, h: src.height, cx: ox + src.width / 2, cy: oy + src.height / 2, sx: 1, sy: 1, rot: 0 };
  if (float) L.hideAnts = true;
  xfUpd(); L.emit('opt'); L.emit('sel'); L.redraw();
};
L.xfSet = o => { if (!L.xf) return; Object.assign(L.xf, o); xfUpd(); L.fastDraw(); };
L.cancelTransform = () => { if (!L.xf || L.xf.move) return; L.xf = null; L.hideAnts = false; L.hist.cancel(); L.emit('opt'); L.emit('sel'); };
L.commitTransform = () => {
  const x = L.xf, d = L.doc; if (!x || x.move) return; const l = d.layers.find(q => q.id === x.layerId), m = new DOMMatrix(x.m);
  const bbox = (w, h, mm, sx = 0, sy = 0) => { const ps = [[0, 0], [w, 0], [w, h], [0, h]].map(([u, v]) => mm.transformPoint({ x: u + sx, y: v + sy })); const x0 = Math.floor(Math.min(...ps.map(p => p.x))), y0 = Math.floor(Math.min(...ps.map(p => p.y))), x1 = Math.ceil(Math.max(...ps.map(p => p.x))), y1 = Math.ceil(Math.max(...ps.map(p => p.y))); return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }; };
  if (x.float) {
    const c = L.cx(l.canvas); c.save(); c.setTransform(1, 0, 0, 1, -l.x, -l.y); c.transform(...x.m); c.imageSmoothingQuality = 'high'; c.drawImage(x.canvas, 0, 0); c.restore();
    const s = L.mk(d.w, d.h), sc = L.cx(s); sc.setTransform(...x.m); sc.drawImage(d.sel, x.ox, x.oy, x.w, x.h, 0, 0, x.w, x.h); d.sel = L.selBounds(s) ? s : null;
  } else if (l.type === 'text' && Math.abs(x.rot) < 1e-3 && x.sx > 0 && x.sy > 0) {
    const b = bbox(x.w, x.h, m), t = l.text; l.text = { ...t, size: Math.max(1, t.size * x.sy) }; L.renderText(l); const dx = b.x - l.x, dy = b.y - l.y; l.x += dx; l.y += dy; l.text = { ...l.text, x: l.text.x + dx, y: l.text.y + dy };
  } else {
    const b = bbox(x.w, x.h, m), n = L.mk(b.w, b.h), c = L.cx(n); c.setTransform(1, 0, 0, 1, -b.x, -b.y); c.transform(...x.m); c.imageSmoothingQuality = 'high'; c.drawImage(x.canvas, 0, 0);
    if (l.mask) { const D = m.translate(-x.ox, -x.oy), mb = bbox(l.mask.width, l.mask.height, D, l.mx, l.my), nm = L.mk(mb.w, mb.h), mc = L.cx(nm); mc.fillRect(0, 0, mb.w, mb.h);
      mc.setTransform(1, 0, 0, 1, -mb.x, -mb.y); mc.transform(D.a, D.b, D.c, D.d, D.e, D.f); mc.clearRect(l.mx, l.my, l.mask.width, l.mask.height); mc.drawImage(l.mask, l.mx, l.my); l.mask = nm; l.mx = mb.x; l.my = mb.y; }
    l.canvas = n; l.x = b.x; l.y = b.y; if (l.type === 'text') { l.type = 'raster'; l.text = null; } l.raw = null;
  }
  L.xf = null; L.hideAnts = false; L.hist.commit(); L.emit('opt'); L.emit('sel'); L.redraw();
};
{ let drag = null;
  const hit = p => { const pts = xfPts(), z = L.doc.zoom; for (const k in HXY) if (Math.hypot(pts[k].x - p.x, pts[k].y - p.y) * z < hs) return k;
    const x = L.xf, dx = p.x - x.cx, dy = p.y - x.cy, c = Math.cos(-x.rot), s = Math.sin(-x.rot), lx = dx * c - dy * s, ly = dx * s + dy * c; return Math.abs(lx) <= Math.abs(x.w * x.sx) / 2 && Math.abs(ly) <= Math.abs(x.h * x.sy) / 2 ? 'move' : 'rot'; };
  XF.down = p => { drag = { h: hit(p), p0: p, s: { ...L.xf } }; };
  XF.hover = p => { const h = hit(p); L.$('#overlay').style.cursor = h === 'move' ? 'move' : h === 'rot' ? 'alias' : 'nwse-resize'; };
  XF.move = (p, e) => { if (!drag) return; const s = drag.s, x = L.xf, h = drag.h;
    if (h === 'move') { x.cx = s.cx + p.x - drag.p0.x; x.cy = s.cy + p.y - drag.p0.y; }
    else if (h === 'rot') { let r = s.rot + Math.atan2(p.y - s.cy, p.x - s.cx) - Math.atan2(drag.p0.y - s.cy, drag.p0.x - s.cx); if (e.shiftKey) r = Math.round(r / (Math.PI / 12)) * Math.PI / 12; x.rot = r; }
    else { const [hx, hy] = HXY[h], cos = Math.cos(s.rot), sin = Math.sin(s.rot), ax0 = -hx * s.w * s.sx / 2, ay0 = -hy * s.h * s.sy / 2, ax = s.cx + ax0 * cos - ay0 * sin, ay = s.cy + ax0 * sin + ay0 * cos;
      const dx = p.x - ax, dy = p.y - ay, lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
      let nsx = hx ? lx * hx / s.w : s.sx, nsy = hy ? ly * hy / s.h : s.sy;
      if (hx && hy && !e.shiftKey) { const k = Math.max(Math.abs(nsx / s.sx), Math.abs(nsy / s.sy)); nsx = (nsx < 0 ? -1 : 1) * Math.abs(s.sx) * k; nsy = (nsy < 0 ? -1 : 1) * Math.abs(s.sy) * k; }
      if (Math.abs(nsx * s.w) < 1) nsx = 1 / s.w; if (Math.abs(nsy * s.h) < 1) nsy = 1 / s.h;
      const ox2 = hx * s.w * nsx / 2, oy2 = hy * s.h * nsy / 2; x.sx = nsx; x.sy = nsy; x.cx = ax + ox2 * cos - oy2 * sin; x.cy = ay + ox2 * sin + oy2 * cos; }
    xfUpd(); L.fastDraw(); L.emit('xf'); };
  XF.up = () => { drag = null; };
  XF.dbl = () => L.commitTransform();
  XF.overlay = c => { const pts = xfPts(), V = k => L.toView(pts[k].x, pts[k].y); c.strokeStyle = '#1473e6'; c.lineWidth = 1; c.beginPath(); ['tl', 'tr', 'br', 'bl'].forEach((k, i) => { const [x, y] = V(k); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.stroke();
    for (const k in HXY) { const [x, y] = V(k); handle(c, x, y); } };
}

/* ---------- crop ---------- */
{ let cr = null, drag = null;
  const RAT = { free: 0, orig: -1, '1:1': 1, '4:5': 4 / 5, '5:4': 5 / 4, '2:3': 2 / 3, '3:2': 3 / 2, '3:4': 3 / 4, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 };
  const ratio = () => { const r = RAT[O().ratio]; return r === -1 ? L.doc.w / L.doc.h : r; };
  const reset = () => { const d = L.doc; if (!d) { cr = null; return; } const b = L.selBounds() || { x: 0, y: 0, w: d.w, h: d.h }; cr = { ...b }; L.O.crop.angle = 0; L.viewRot = null; L.hideAnts = true; fitRatio(); L.emit('opt'); L.redraw(); };
  const fitRatio = () => { const r = ratio(); if (!r || !cr) return; const cx = cr.x + cr.w / 2, cy = cr.y + cr.h / 2; let w = cr.w, h = w / r; if (h > cr.h) { h = cr.h; w = h * r; } cr = { x: cx - w / 2, y: cy - h / 2, w, h }; };
  const hpts = () => ({ tl: [cr.x, cr.y], tr: [cr.x + cr.w, cr.y], br: [cr.x + cr.w, cr.y + cr.h], bl: [cr.x, cr.y + cr.h], t: [cr.x + cr.w / 2, cr.y], r: [cr.x + cr.w, cr.y + cr.h / 2], b: [cr.x + cr.w / 2, cr.y + cr.h], l: [cr.x, cr.y + cr.h / 2] });
  const hit = p => { const P = hpts(), z = L.doc.zoom; for (const k in P) if (Math.hypot(P[k][0] - p.x, P[k][1] - p.y) * z < hs + 2) return k; return p.x >= cr.x && p.y >= cr.y && p.x <= cr.x + cr.w && p.y <= cr.y + cr.h ? 'move' : 'new'; };
  L.applyCrop = () => {
    const d = L.doc; if (!cr || !d) return; const r = { x: Math.round(cr.x), y: Math.round(cr.y), w: Math.max(1, Math.round(cr.w)), h: Math.max(1, Math.round(cr.h)) }, ang = O().angle || 0, del = O().del;
    L.viewRot = null;
    L.edit('Crop', () => {
      const R = new DOMMatrix().translate(-r.x, -r.y).translate(d.w / 2, d.h / 2).rotate(ang).translate(-d.w / 2, -d.h / 2);
      for (const l of d.layers) {
        if (ang) { if (l.canvas) { const n = L.mk(r.w, r.h), c = L.cx(n); c.setTransform(R.a, R.b, R.c, R.d, R.e, R.f); c.imageSmoothingQuality = 'high'; c.drawImage(l.canvas, l.x, l.y); l.canvas = n; l.x = l.y = 0; if (l.type === 'text') { l.type = 'raster'; l.text = null; } l.raw = null; }
          if (l.mask) { const n = L.mk(r.w, r.h), c = L.cx(n); c.fillRect(0, 0, r.w, r.h); c.setTransform(R.a, R.b, R.c, R.d, R.e, R.f); c.clearRect(l.mx, l.my, l.mask.width, l.mask.height); c.drawImage(l.mask, l.mx, l.my); l.mask = n; l.mx = l.my = 0; } }
        else { l.x -= r.x; l.y -= r.y; l.mx -= r.x; l.my -= r.y; if (l.text) l.text = { ...l.text, x: l.text.x - r.x, y: l.text.y - r.y };
          if (del && l.canvas && l.type === 'raster') { const n = L.mk(r.w, r.h); L.cx(n).drawImage(l.canvas, l.x, l.y); l.canvas = n; l.x = l.y = 0; l.raw = null; } }
      }
      d.sel = null; d.w = r.w; d.h = r.h;
    });
    cr = { x: 0, y: 0, w: d.w, h: d.h }; L.O.crop.angle = 0; L.fit(); L.emit('opt'); L.emit('docs');
  };
  L.defTool('crop', { name: 'Crop', key: 'c', icon: 'crop', hint: 'Drag the corners to choose what to keep, then press Enter (or double-click). Use Straighten to level a tilted horizon.',
    opts: [{ k: 'ratio', label: 'Ratio', type: 'select', def: 'free', opts: [['free', 'Free'], ['orig', 'Original'], ['1:1', '1 : 1 (square)'], ['4:5', '4 : 5'], ['5:4', '5 : 4'], ['2:3', '2 : 3'], ['3:2', '3 : 2'], ['3:4', '3 : 4'], ['4:3', '4 : 3'], ['16:9', '16 : 9'], ['9:16', '9 : 16']] },
      { k: 'angle', label: 'Straighten', min: -45, max: 45, def: 0, step: 0.1, unit: '°' }, { k: 'del', label: 'Delete cropped pixels', type: 'check', def: false },
      { type: 'button', label: 'Reset', act: () => reset() }, { type: 'button', label: '✓ Apply crop', primary: true, act: () => L.applyCrop() }],
    activate: reset, deactivate() { cr = null; L.viewRot = null; L.hideAnts = false; L.emit('sel'); L.redraw(); }, cancel() { if (L.toolId === 'crop') reset(); },
    optChanged(k) { const d = L.doc; if (k === 'ratio') fitRatio(); if (k === 'angle') L.viewRot = O().angle ? { angle: O().angle, cx: d.w / 2, cy: d.h / 2 } : null; L.redraw(); },
    down(p) { if (!cr) reset(); const h = hit(p); drag = { h, p0: p, r: { ...cr } }; if (h === 'new') cr = { x: p.x, y: p.y, w: 0, h: 0 }; },
    move(p, e) { if (!drag) return; const s = drag.r, h = drag.h, rt = ratio() || (e.shiftKey && s.w && s.h ? s.w / s.h : 0); let x0 = s.x, y0 = s.y, x1 = s.x + s.w, y1 = s.y + s.h;
      if (h === 'move') { cr = { ...s, x: s.x + p.x - drag.p0.x, y: s.y + p.y - drag.p0.y }; }
      else { if (h === 'new') { x0 = drag.p0.x; y0 = drag.p0.y; x1 = p.x; y1 = p.y; if (rt) { const w = x1 - x0, hh = Math.abs(w) / rt; y1 = y0 + (y1 < y0 ? -hh : hh); } }
        else { const [hx, hy] = HXY[h]; if (hx < 0) x0 = p.x; if (hx > 0) x1 = p.x; if (hy < 0) y0 = p.y; if (hy > 0) y1 = p.y;
          if (rt) { if (hx) { const hh = Math.abs(x1 - x0) / rt; if (hy < 0) y0 = y1 - hh; else if (hy > 0) y1 = y0 + hh; else { const cy = (s.y + s.h / 2); y0 = cy - hh / 2; y1 = cy + hh / 2; } } else { const ww = Math.abs(y1 - y0) * rt, cx = s.x + s.w / 2; x0 = cx - ww / 2; x1 = cx + ww / 2; } } }
        cr = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; }
      L.status(`${Math.round(cr.w)} × ${Math.round(cr.h)} px`); L.drawOverlay(); },
    up() { drag = null; if (cr && (cr.w < 2 || cr.h < 2)) reset(); },
    hover(p) { if (!cr) return; const h = hit(p); L.$('#overlay').style.cursor = h === 'move' ? 'move' : h === 'new' ? 'crosshair' : (h === 't' || h === 'b') ? 'ns-resize' : (h === 'l' || h === 'r') ? 'ew-resize' : (h === 'tl' || h === 'br') ? 'nwse-resize' : 'nesw-resize'; },
    dbl() { L.applyCrop(); },
    keydown(e) { if (e.key === 'Enter') { L.applyCrop(); return true; } if (e.key === 'Escape') { reset(); return true; } return false; },
    overlay(c) { if (!cr) return; const [vw, vh] = L.viewSize(), [x, y] = L.toView(cr.x, cr.y), w = cr.w * L.doc.zoom, h = cr.h * L.doc.zoom;
      c.fillStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.rect(0, 0, vw, vh); c.rect(x, y, w, h); c.fill('evenodd');
      c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1; c.strokeRect(x + .5, y + .5, w, h);
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.beginPath(); for (let i = 1; i < 3; i++) { c.moveTo(x + w * i / 3, y); c.lineTo(x + w * i / 3, y + h); c.moveTo(x, y + h * i / 3); c.lineTo(x + w, y + h * i / 3); } c.stroke();
      const P = hpts(); for (const k in P) { const [hx, hy] = L.toView(P[k][0], P[k][1]); handle(c, hx, hy); } },
  });
}

/* ---------- eyedropper / hand / zoom ---------- */
L.sampleView = (vx, vy, n = 1) => { const a = L.lastAcc; if (!a) return null; const dpr = a.width / L.viewSize()[0], x = Math.round(vx * dpr - n / 2), y = Math.round(vy * dpr - n / 2);
  const t = L.mk(n, n), c = L.cx(t, { willReadFrequently: true }); c.drawImage(a, -x, -y); const d = c.getImageData(0, 0, n, n).data; let r = 0, g = 0, b = 0, w = 0; for (let i = 0; i < d.length; i += 4) { const al = d[i + 3] / 255; r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; w += al; } return w ? [r / w, g / w, b / w] : null; };
{ const pickC = (p, e) => { const c = L.sampleView(p.vx, p.vy, +O().n); if (!c) return; const h = L.rgbToHex(...c); e.altKey ? L.setBg(h) : L.setFg(h); };
  L.defTool('eyedropper', { name: 'Eyedropper', key: 'i', icon: 'dropper', hint: 'Click anywhere in the photo to pick up its colour as the foreground colour. Option-click sets the background colour.',
    opts: [{ k: 'n', label: 'Sample size', type: 'select', def: '1', opts: [['1', 'Point'], ['3', '3 × 3 average'], ['5', '5 × 5 average'], ['11', '11 × 11 average']] }], down: pickC, move: pickC }); }
L.defTool('hand', { name: 'Hand', key: 'h', icon: 'hand', hint: 'Drag to move around the photo. Tip: hold the Space bar with any tool to do the same.' });
{ let s = null;
  L.defTool('zoom', { name: 'Zoom', key: 'z', icon: 'zoom', hint: 'Click to zoom in, Option-click to zoom out, or drag left/right. Tip: pinch or ⌘-scroll works with any tool.',
    down(p) { s = { vx: p.vx, vy: p.vy, z: L.doc.zoom, moved: false }; },
    move(p) { if (!s) return; if (Math.abs(p.vx - s.vx) > 3) s.moved = true; if (s.moved) L.zoomTo(s.z * Math.exp((p.vx - s.vx) * 0.01), s.vx, s.vy); },
    up(p, e) { if (s && !s.moved) L.zoomTo(L.doc.zoom * (e.altKey ? 1 / 1.5 : 1.5), p.vx, p.vy); s = null; } }); }

/* ---------- text ---------- */
L.FONTS = ['Helvetica Neue', 'Arial', 'Avenir Next', 'Futura', 'Gill Sans', 'Optima', 'Verdana', 'Georgia', 'Times New Roman', 'Baskerville', 'Didot', 'Palatino', 'American Typewriter', 'Courier New', 'Menlo', 'Impact', 'Copperplate', 'Marker Felt', 'Chalkboard SE', 'Snell Roundhand', 'Brush Script MT', 'Papyrus'];
L.renderText = l => {
  const t = l.text, font = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${t.size}px "${t.font}", sans-serif`, lines = (t.str || ' ').split('\n');
  const m = L.cx(L.mk(1, 1)); m.font = font; let mw = 1; for (const s of lines) mw = Math.max(mw, m.measureText(s).width);
  const lh = t.size * (t.lh || 1.2), pad = Math.ceil(t.size * 0.35), cv = L.mk(Math.ceil(mw) + pad * 2, Math.ceil(lh * lines.length) + pad * 2), c = L.cx(cv);
  c.font = font; c.fillStyle = t.color; c.textBaseline = 'alphabetic'; c.textAlign = t.align || 'left';
  const ax = t.align === 'center' ? pad + mw / 2 : t.align === 'right' ? pad + mw : pad;
  lines.forEach((s, i) => c.fillText(s, ax, pad + t.size * 0.82 + i * lh));
  l.canvas = cv; l.x = Math.round(t.x - ax); l.y = Math.round(t.y - pad);
};
{ const box = () => L.$('#textbox'), ta = () => L.$('#textbox textarea');
  const fromOpts = () => { const o = L.O.text; return { font: o.font, size: +o.size, bold: o.bold, italic: o.italic, align: o.align, lh: +o.lh }; };
  const cur = () => L.textEdit && L.doc.layers.find(l => l.id === L.textEdit.id);
  const begin = (l, isNew) => { L.textEdit = { id: l.id, isNew }; const b = box(), [vx, vy] = L.toView(l.text.x, l.text.y + l.text.size * 1.3 * Math.max(1, l.text.str.split('\n').length)), [vw, vh] = L.viewSize();
    b.hidden = false; b.style.left = L.clamp(vx, 8, vw - 300) + 'px'; b.style.top = L.clamp(vy + 12, 8, vh - 130) + 'px'; ta().value = l.text.str; ta().focus(); ta().select();
    Object.assign(L.O.text, { font: l.text.font, size: Math.round(l.text.size), bold: l.text.bold, italic: l.text.italic, align: l.text.align, lh: l.text.lh }); L.emit('opt'); L.emit('layers'); L.redraw(); };
  L.commitText = () => { const l = cur(); if (!L.textEdit) return; const isNew = L.textEdit.isNew; L.textEdit = null; box().hidden = true;
    if (!l || !l.text.str.trim()) { L.hist.cancel(); } else { if (isNew || /^Text/.test(l.name)) l.name = l.text.str.split('\n')[0].slice(0, 24); L.hist.commit(); } L.emit('layers'); L.redraw(); };
  L.cancelText = () => { if (!L.textEdit) return; L.textEdit = null; box().hidden = true; L.hist.cancel(); };
  L.textInput = () => { const l = cur(); if (!l) return; l.text = { ...l.text, str: ta().value }; L.renderText(l); L.redraw(); };
  L.on('color', () => { const l = cur(); if (l) { l.text = { ...l.text, color: L.fg }; L.renderText(l); L.redraw(); } });
  L.defTool('text', { name: 'Text', key: 't', icon: 'text', hint: 'Click on the photo and type. Click existing text with this tool to edit it. Change font, size and style in the bar above; colour is the foreground colour.',
    opts: [{ k: 'font', label: 'Font', type: 'select', def: 'Helvetica Neue', opts: L.FONTS.map(f => [f, f]), font: true }, { k: 'size', label: 'Size', min: 4, max: 2000, def: 72, unit: 'px', log: true },
      { k: 'bold', label: 'Bold', type: 'check', def: false }, { k: 'italic', label: 'Italic', type: 'check', def: false }, { k: 'align', label: 'Align', type: 'select', def: 'left', opts: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']] }, { k: 'lh', label: 'Line height', min: 0.6, max: 3, def: 1.2, step: 0.05 }],
    activate() { const d = L.doc, o = L.O.text; if (d && !o._set) { o.size = Math.max(12, Math.round(d.h / 14)); L.emit('opt'); } },
    deactivate() { if (L.textEdit) L.commitText(); }, cancel() { L.cancelText(); },
    optChanged() { L.O.text._set = true; let l = cur(); if (l) { l.text = { ...l.text, ...fromOpts() }; L.renderText(l); L.redraw(); return; }
      l = L.active(); if (l && l.type === 'text' && !l.locked) L.edit('Text Style', () => { l.text = { ...l.text, ...fromOpts() }; L.renderText(l); }); },
    down(p) { const d = L.doc; if (L.textEdit) { L.commitText(); return false; }
      for (let i = d.layers.length - 1; i >= 0; i--) { const l = d.layers[i]; if (l.type === 'text' && l.visible && !l.locked && p.x >= l.x && p.y >= l.y && p.x <= l.x + l.canvas.width && p.y <= l.y + l.canvas.height) { d.activeId = l.id; L.hist.begin('Edit Text'); begin(l, false); return false; } }
      L.hist.begin('Add Text'); const l = L.newLayer({ type: 'text', name: 'Text', text: { str: '', x: Math.round(p.x), y: Math.round(p.y), color: L.fg, ...fromOpts() } }); L.renderText(l); L.addLayer(l); begin(l, true); return false; },
  }); }

/* ---------- shapes ---------- */
{ let a = null, b = null;
  const path = (c, o, A, B, shift) => { let x = Math.min(A.x, B.x), y = Math.min(A.y, B.y), w = Math.abs(B.x - A.x), h = Math.abs(B.y - A.y); const s = o.shape;
    if (shift && s !== 'line' && s !== 'arrow') { const m = Math.max(w, h); if (B.x < A.x) x = A.x - m; if (B.y < A.y) y = A.y - m; w = h = m; }
    c.beginPath();
    if (s === 'rect') c.rect(x, y, w, h); else if (s === 'round') c.roundRect(x, y, w, h, Math.min(o.radius, w / 2, h / 2)); else if (s === 'ellipse') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 6.2832);
    else if (s === 'tri') { c.moveTo(x + w / 2, y); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.closePath(); }
    else if (s === 'star') { const cx = x + w / 2, cy = y + h / 2; for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.4 : 1, an = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(cx + Math.cos(an) * w / 2 * r, cy + Math.sin(an) * h / 2 * r); } c.closePath(); }
    else { let bx = B.x, by = B.y; if (shift) { const an = Math.round(Math.atan2(by - A.y, bx - A.x) / (Math.PI / 4)) * Math.PI / 4, dd = Math.hypot(bx - A.x, by - A.y); bx = A.x + Math.cos(an) * dd; by = A.y + Math.sin(an) * dd; }
      c.moveTo(A.x, A.y); c.lineTo(bx, by); if (s === 'arrow') { const an = Math.atan2(by - A.y, bx - A.x), hl = Math.max(o.width * 3.5, 10); c.moveTo(bx - Math.cos(an - 0.45) * hl, by - Math.sin(an - 0.45) * hl); c.lineTo(bx, by); c.lineTo(bx - Math.cos(an + 0.45) * hl, by - Math.sin(an + 0.45) * hl); } } };
  const paint = (c, o) => { const line = o.shape === 'line' || o.shape === 'arrow'; if (o.style === 'fill' && !line) { c.fillStyle = L.fg; c.fill(); } else { c.strokeStyle = L.fg; c.lineWidth = Math.max(1, o.width); c.lineCap = 'round'; c.lineJoin = line ? 'round' : 'miter'; c.stroke(); } };
  let sh = false;
  L.defTool('shape', { name: 'Shape', key: 'u', icon: 'shape', hint: 'Drag to draw a shape in the foreground colour on its own new layer. Hold Shift for squares, circles and straight lines.',
    opts: [{ k: 'shape', label: 'Shape', type: 'select', def: 'rect', opts: [['rect', 'Rectangle'], ['round', 'Rounded rectangle'], ['ellipse', 'Ellipse'], ['tri', 'Triangle'], ['star', 'Star'], ['line', 'Line'], ['arrow', 'Arrow']] },
      { k: 'style', label: 'Style', type: 'select', def: 'fill', opts: [['fill', 'Filled'], ['stroke', 'Outline']] }, { k: 'width', label: 'Line width', min: 1, max: 300, def: 8, unit: 'px', log: true }, { k: 'radius', label: 'Corner radius', min: 0, max: 500, def: 30, unit: 'px' }],
    down(p) { a = b = { x: p.x, y: p.y }; }, move(p, e) { if (!a) return; b = { x: p.x, y: p.y }; sh = e.shiftKey; L.drawOverlay(); },
    up(p, e) { if (!a) return; const A = a, B = b; a = b = null; L.drawOverlay(); if (Math.hypot(B.x - A.x, B.y - A.y) < 2) return; const o = O(), d = L.doc, pad = Math.ceil(o.width * 4 + 4);
      const x0 = Math.floor(Math.min(A.x, B.x) - Math.abs(B.x - A.x) - pad), y0 = Math.floor(Math.min(A.y, B.y) - Math.abs(B.y - A.y) - pad), w = Math.ceil(Math.abs(B.x - A.x) * 3 + pad * 2), h = Math.ceil(Math.abs(B.y - A.y) * 3 + pad * 2);
      const big = L.mk(w, h), c = L.cx(big); c.translate(-x0, -y0); path(c, o, A, B, e.shiftKey); paint(c, o);
      const bb = L.selBounds(big); if (!bb) return; const cv = L.mk(bb.w, bb.h); L.cx(cv).drawImage(big, -bb.x, -bb.y);
      L.edit('Draw Shape', () => L.addLayer(L.newLayer({ name: 'Shape', canvas: cv, x: x0 + bb.x, y: y0 + bb.y }))); },
    overlay(c) { if (!a) return; const d = L.doc; c.save(); c.translate(d.px, d.py); c.scale(d.zoom, d.zoom); path(c, O(), a, b, sh); c.globalAlpha = 0.8; paint(c, O()); c.restore(); },
  }); }

/* ---------- pointer plumbing ---------- */
L.cancelModes = () => { if (L.textEdit) L.cancelText(); if (L.xf && !L.xf.move) L.cancelTransform(); const t = L.tools[L.toolId]; if (t && t.cancel) t.cancel(); };
L.setTool = id => { if (!L.tools[id]) return; const old = L.tools[L.toolId]; if (L.xf && !L.xf.move) L.commitTransform(); if (old && old.deactivate) old.deactivate(); L.toolId = id; const t = L.tools[id]; if (t.activate && L.doc) t.activate(); L.emit('tool'); L.emit('opt'); setCursor(); L.drawOverlay(); };
const setCursor = () => { const ov = L.$('#overlay'), t = L.tools[L.toolId]; if (!ov) return; let c = 'crosshair';
  if (L.space || L.toolId === 'hand') c = 'grab'; else if (L.modal) c = 'grab'; else if (t.brush) c = L.doc && L.O[L.toolId].size * L.doc.zoom > 6 ? 'none' : 'crosshair'; else if (L.toolId === 'move') c = 'default'; else if (L.toolId === 'text') c = 'text'; else if (L.toolId === 'zoom') c = 'zoom-in';
  ov.style.cursor = c; };
L.setCursor = setCursor;
L.status = s => { const e = L.$('#st-info'); if (e) e.textContent = s || ''; };
L.overlayHook = c => { const t = L.tools[L.toolId]; if (L.xf && !L.xf.move) XF.overlay(c); else if (t.overlay) t.overlay(c);
  if (t.brush && L.hover && !L.space && !L.modal && !(L.xf && !L.xf.move)) { const r = L.O[L.toolId].size * L.doc.zoom / 2; if (r > 3) { c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,.7)'; c.beginPath(); c.arc(L.hover.vx, L.hover.vy, r + 1, 0, 6.2832); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(L.hover.vx, L.hover.vy, r, 0, 6.2832); c.stroke(); } } };
L.initTools = () => {
  const ov = L.$('#overlay'); let pan = null;
  const pt = e => { const r = ov.getBoundingClientRect(), vx = e.clientX - r.left, vy = e.clientY - r.top, [x, y] = L.toDoc(vx, vy); return { x, y, vx, vy, pr: e.pointerType === 'pen' ? e.pressure : null }; };
  const H = () => (L.xf && !L.xf.move) ? XF : L.tools[L.toolId];
  ov.addEventListener('pointerdown', e => { const d = L.doc; if (!d || e.button === 2) return; ov.setPointerCapture(e.pointerId); const p = pt(e); L.hover = p; if (document.activeElement && document.activeElement.blur && !L.textEdit) document.activeElement.blur();
    if (e.button === 1 || L.space || L.modal || (L.toolId === 'hand' && !(L.xf && !L.xf.move))) { pan = { vx: p.vx, vy: p.vy, px: d.px, py: d.py }; ov.style.cursor = 'grabbing'; return; }
    if (L.textEdit) { L.commitText(); return; }
    if (e.altKey && ['brush', 'bucket', 'shape', 'gradient'].includes(L.toolId)) { const c = L.sampleView(p.vx, p.vy, 1); if (c) L.setFg(L.rgbToHex(...c)); return; }
    const h = H(); L.pointerDown = true; try { if (!h.down || h.down(p, e) === false) L.pointerDown = false; } catch (err) { L.pointerDown = false; console.error(err); L.toast('Tool error: ' + err.message); } });
  ov.addEventListener('pointermove', e => { const d = L.doc; if (!d) return; const p = pt(e); L.hover = p; L.$('#st-pos').textContent = `${Math.round(p.x)}, ${Math.round(p.y)}`;
    if (pan) { d.px = pan.px + p.vx - pan.vx; d.py = pan.py + p.vy - pan.vy; L.viewChanged(); return; }
    const h = H();
    if (L.pointerDown) { if (h.move) { const evs = h.brush && e.getCoalescedEvents ? e.getCoalescedEvents() : null; if (evs && evs.length > 1) for (const ce of evs) h.move(pt(ce), e); else h.move(p, e); } }
    else if (h.hover) h.hover(p, e);
    if (h.brush) L.drawOverlay(); });
  const end = e => { if (!L.doc) return; const p = pt(e); if (pan) { pan = null; setCursor(); return; } if (L.pointerDown) { L.pointerDown = false; const h = H(); try { if (h.up) h.up(p, e); } catch (err) { console.error(err); L.stroke = null; if (L.doc.pending) L.hist.cancel(); L.toast('Tool error: ' + err.message); } } };
  ov.addEventListener('pointerup', end); ov.addEventListener('pointercancel', end);
  ov.addEventListener('pointerleave', () => { L.hover = null; L.drawOverlay(); });
  ov.addEventListener('dblclick', e => { if (!L.doc || L.modal) return; const h = H(); if (h.dbl) h.dbl(pt(e), e); });
  ov.addEventListener('contextmenu', e => e.preventDefault());
  ov.addEventListener('mousedown', e => e.preventDefault());
  ov.addEventListener('wheel', e => { e.preventDefault(); const d = L.doc; if (!d) return; const r = ov.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey || e.altKey) L.zoomTo(d.zoom * Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? 0.012 : 0.004)), e.clientX - r.left, e.clientY - r.top);
    else { d.px -= e.deltaX; d.py -= e.deltaY; L.viewChanged(); } }, { passive: false });
  L.on('view', setCursor); L.on('opt', setCursor);
};
})();
