'use strict';
/* Sol — compositor, viewport, selection outline ("marching ants") */
(() => {
const L = window.L, G = L.GL;
let view, over, vctx, octx, vw = 100, vh = 100, dpr = 1, raf = 0, fastUntil = 0, idleT = 0;
const pool = {};
const buf = (B, name, W, H) => { let c = B[name]; if (!c) c = B[name] = L.mk(W, H); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } return c; };
const I = c => c.setTransform(1, 0, 0, 1, 0, 0);

const fxOn = l => l.fx && ((l.fx.shadow && l.fx.shadow.on) || (l.fx.glow && l.fx.glow.on) || (l.fx.stroke && l.fx.stroke.on));

function maskInto(B, tcv, l, M, W, H) {
  const m2 = buf(B, 'tmp2', W, H), x = L.cx(m2);
  I(x); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H);
  x.setTransform(...M); x.imageSmoothingEnabled = true; x.drawImage(l.mask, l.mx, l.my);
  const st = L.stroke && L.stroke.layerId === l.id && L.stroke.isMask ? L.stroke : null;
  if (st) { x.globalAlpha = st.opacity; x.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over'; x.drawImage(st.canvas, 0, 0); x.globalAlpha = 1; }
  /* everything outside the mask canvas counts as visible */
  x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#000'; x.beginPath();
  x.rect(-1e6, -1e6, 2e6, 2e6); x.rect(l.mx, l.my, l.mask.width, l.mask.height); x.fill('evenodd');
  const t = L.cx(tcv); I(t); t.globalAlpha = 1; t.globalCompositeOperation = 'destination-in'; t.drawImage(m2, 0, 0); t.globalCompositeOperation = 'source-over';
}

function drawFx(B, a, tcv, l, scale, W, H) {
  const fx = l.fx, BIG = W + 64;
  for (const k of ['shadow', 'glow']) {
    const f = fx[k]; if (!f || !f.on) continue;
    a.save(); a.globalAlpha = l.opacity * f.opacity; a.shadowColor = f.color; a.shadowBlur = f.blur * scale;
    const an = (f.angle || 0) * Math.PI / 180, dist = (k === 'shadow' ? f.distance : 0) * scale;
    a.shadowOffsetX = BIG - Math.cos(an) * dist; a.shadowOffsetY = Math.sin(an) * dist;
    a.drawImage(tcv, -BIG, 0); if (k === 'glow') a.drawImage(tcv, -BIG, 0); a.restore();
  }
  const s = fx.stroke;
  if (s && s.on) {
    const m2 = buf(B, 'tmp2', W, H), x = L.cx(m2), r = s.size * scale, n = L.clamp(Math.ceil(r * 3), 12, 48);
    I(x); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H);
    for (let i = 0; i < n; i++) x.drawImage(tcv, Math.cos(i / n * 6.2832) * r, Math.sin(i / n * 6.2832) * r);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = s.color; x.fillRect(0, 0, W, H);
    a.save(); a.globalAlpha = l.opacity; a.drawImage(m2, 0, 0); a.restore();
  }
}

/* Composite document d through matrix M into a W×H buffer. Used for the screen (view res) and export (full res). */
L.renderDoc = (d, B, W, H, M, o = {}) => {
  const acc = buf(B, 'acc', W, H), a = L.cx(acc);
  I(a); a.globalAlpha = 1; a.globalCompositeOperation = 'source-over'; a.clearRect(0, 0, W, H);
  a.save(); a.setTransform(...M); a.beginPath(); a.rect(0, 0, d.w, d.h); a.clip();
  const scale = Math.hypot(M[0], M[1]);
  const smooth = c => { c.imageSmoothingEnabled = scale < 3; c.imageSmoothingQuality = o.fast ? 'low' : 'high'; };
  for (const l of d.layers) {
    if (!l.visible || (o.skip && o.skip(l))) continue;
    const hasMask = l.mask && l.maskOn;
    if (l.type === 'adjust') {
      if (!G.ok) continue;
      let r;
      try { r = G.apply(acc, l.adj.type, { ...l.adj.params, _opaque: 1 }, scale); } catch (e) { console.warn(e); continue; }
      const tcv = buf(B, 'tmp', W, H), t = L.cx(tcv);
      I(t); t.globalAlpha = 1; t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, H); t.drawImage(r, 0, 0);
      if (hasMask) maskInto(B, tcv, l, M, W, H);
      I(a); a.globalAlpha = l.opacity; a.globalCompositeOperation = 'source-atop'; a.drawImage(tcv, 0, 0); a.setTransform(...M);
      continue;
    }
    if (!l.canvas) continue;
    const st = !o.clean && L.stroke && L.stroke.layerId === l.id && !L.stroke.isMask ? L.stroke : null;
    const pf = !o.clean && L.pf && L.pf.layerId === l.id && L.pf.on ? L.pf : null;
    const xf = !o.clean && L.xf && L.xf.layerId === l.id ? L.xf : null;
    const fx = fxOn(l);
    if (!st && !pf && !xf && !hasMask && !fx) {
      smooth(a); a.globalAlpha = l.opacity; a.globalCompositeOperation = l.blend; a.drawImage(l.canvas, l.x, l.y); continue;
    }
    const tcv = buf(B, 'tmp', W, H), t = L.cx(tcv);
    I(t); t.globalAlpha = 1; t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, H);
    t.setTransform(...M); smooth(t);
    if (xf) { t.save(); t.transform(...xf.m); t.imageSmoothingEnabled = true; t.drawImage(xf.canvas, 0, 0); t.restore(); if (xf.under) t.globalCompositeOperation = 'destination-over', t.drawImage(xf.under, l.x, l.y), t.globalCompositeOperation = 'source-over'; }
    else t.drawImage(l.canvas, l.x, l.y);
    if (st) {
      if (d.sel) {
        const m2 = buf(B, 'tmp2', W, H), x = L.cx(m2); I(x); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H);
        x.setTransform(...M); x.drawImage(st.canvas, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(d.sel, 0, 0);
        I(t); t.globalAlpha = st.opacity; t.globalCompositeOperation = st.erase ? 'destination-out' : (st.blend || 'source-over'); t.drawImage(m2, 0, 0);
      } else { t.globalAlpha = st.opacity; t.globalCompositeOperation = st.erase ? 'destination-out' : (st.blend || 'source-over'); t.drawImage(st.canvas, 0, 0); }
      t.globalAlpha = 1; t.globalCompositeOperation = 'source-over';
    }
    if (pf && G.ok) {
      try {
        const rect = { o: [M[4] + l.x * scale, M[5] + l.y * scale], s: [l.canvas.width * scale, l.canvas.height * scale] };
        const r = G.apply(tcv, pf.type, pf.params, scale, rect);
        if (d.sel) {
          const m2 = buf(B, 'tmp2', W, H), x = L.cx(m2); I(x); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H); x.drawImage(r, 0, 0);
          x.setTransform(...M); x.globalCompositeOperation = 'destination-in'; x.drawImage(d.sel, 0, 0);
          t.setTransform(...M); t.globalCompositeOperation = 'destination-out'; t.drawImage(d.sel, 0, 0);
          I(t); t.globalCompositeOperation = 'lighter'; t.drawImage(m2, 0, 0); t.globalCompositeOperation = 'source-over';
        } else { I(t); t.clearRect(0, 0, W, H); t.drawImage(r, 0, 0); }
      } catch (e) { console.warn(e); }
    }
    if (hasMask) maskInto(B, tcv, l, M, W, H);
    I(a);
    if (fx) drawFx(B, a, tcv, l, scale, W, H);
    a.globalAlpha = l.opacity; a.globalCompositeOperation = l.blend; a.drawImage(tcv, 0, 0);
    a.setTransform(...M);
  }
  a.restore(); a.globalAlpha = 1; a.globalCompositeOperation = 'source-over';
  return acc;
};
/* full-resolution flattened copy of the document */
L.flatten = (d, o) => L.renderDoc(d || L.doc, {}, (d || L.doc).w, (d || L.doc).h, [1, 0, 0, 1, 0, 0], Object.assign({ clean: true }, o));

/* ---------- viewport ---------- */
L.viewM = () => {
  const d = L.doc, s = d.zoom * dpr; let m = new DOMMatrix([s, 0, 0, s, d.px * dpr, d.py * dpr]);
  if (L.viewRot) { const r = L.viewRot; m = m.translate(r.cx, r.cy).rotate(r.angle).translate(-r.cx, -r.cy); }
  return [m.a, m.b, m.c, m.d, m.e, m.f];
};
L.toDoc = (vx, vy) => [(vx - L.doc.px) / L.doc.zoom, (vy - L.doc.py) / L.doc.zoom];
L.toView = (x, y) => [x * L.doc.zoom + L.doc.px, y * L.doc.zoom + L.doc.py];
L.viewSize = () => [vw, vh];
L.zoomTo = (z, cx = vw / 2, cy = vh / 2) => {
  const d = L.doc; if (!d) return; z = L.clamp(z, 0.01, 64);
  const [x, y] = L.toDoc(cx, cy); d.zoom = z; d.px = cx - x * z; d.py = cy - y * z; L.viewChanged();
};
L.fit = () => { const d = L.doc; if (!d) return; const z = Math.min((vw - 60) / d.w, (vh - 60) / d.h, 8); d.zoom = Math.max(z, 0.01); d.px = (vw - d.w * d.zoom) / 2; d.py = (vh - d.h * d.zoom) / 2; L.viewChanged(); };
L.viewChanged = () => { fastUntil = performance.now() + 180; L.redraw(); L.emit('view'); };
L.resize = () => {
  const vp = L.$('#viewport'); vw = vp.clientWidth; vh = vp.clientHeight; dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const c of [view, over]) { c.width = Math.max(1, Math.round(vw * dpr)); c.height = Math.max(1, Math.round(vh * dpr)); c.style.width = vw + 'px'; c.style.height = vh + 'px'; }
  L.redraw();
};
L.redraw = () => { if (!raf) raf = requestAnimationFrame(paint); };
L.fastDraw = () => { fastUntil = performance.now() + 180; L.redraw(); };

let checker;
function paint() {
  raf = 0; if (!vctx) return;
  const W = view.width, H = view.height, d = L.doc;
  I(vctx); vctx.fillStyle = L.workColor || '#0d1620'; vctx.fillRect(0, 0, W, H);
  if (!d) { I(octx); octx.clearRect(0, 0, W, H); return; }
  const fast = performance.now() < fastUntil || !!L.stroke;
  const M = L.viewM();
  let acc;
  try { acc = L.renderDoc(d, pool, W, H, M, { fast }); } catch (e) { console.error(e); return; }
  if (!checker) { const p = L.mk(16, 16), x = L.cx(p); x.fillStyle = '#fff'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#ccc'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8); checker = vctx.createPattern(p, 'repeat'); }
  vctx.save(); vctx.setTransform(...M); { const o = 5 * dpr / (d.zoom * dpr), b = 2 / d.zoom; vctx.fillStyle = '#05080b'; if (!L.viewRot) vctx.fillRect(o - b, o - b, d.w + b * 2, d.h + b * 2); vctx.fillRect(-b, -b, d.w + b * 2, d.h + b * 2); }
  vctx.beginPath(); vctx.rect(0, 0, d.w, d.h); I(vctx); vctx.clip(); vctx.fillStyle = checker; vctx.fillRect(0, 0, W, H); vctx.restore();
  vctx.drawImage(acc, 0, 0);
  if (d.zoom * dpr >= 12) { /* pixel grid */
    const [x0, y0] = L.toDoc(0, 0), [x1, y1] = L.toDoc(vw, vh);
    vctx.save(); vctx.strokeStyle = 'rgba(128,128,128,.35)'; vctx.lineWidth = 1; vctx.beginPath();
    for (let x = Math.max(0, Math.ceil(x0)); x <= Math.min(d.w, x1); x++) { const v = Math.round((x * d.zoom + d.px) * dpr) + .5; vctx.moveTo(v, Math.max(0, d.py * dpr)); vctx.lineTo(v, Math.min(H, (d.py + d.h * d.zoom) * dpr)); }
    for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(d.h, y1); y++) { const v = Math.round((y * d.zoom + d.py) * dpr) + .5; vctx.moveTo(Math.max(0, d.px * dpr), v); vctx.lineTo(Math.min(W, (d.px + d.w * d.zoom) * dpr), v); }
    vctx.stroke(); vctx.restore();
  }
  L.lastAcc = acc; L.emit('painted', acc);
  antsDirty = true; L.drawOverlay();
  if (fast && !L.stroke) { clearTimeout(idleT); idleT = setTimeout(L.redraw, 200); }
}

/* ---------- marching ants ---------- */
let antsDirty = true, antsCv, antsImg, antsEdges = null, antsPhase = 0, antsSrc;
function buildAnts() {
  antsDirty = false; const d = L.doc;
  if (!d || !d.sel || L.hideAnts) { antsEdges = null; return; }
  const w = vw, h = vh;
  if (!antsSrc) antsSrc = L.mk(w, h); if (antsSrc.width !== w || antsSrc.height !== h) { antsSrc.width = w; antsSrc.height = h; }
  const x = L.cx(antsSrc, { willReadFrequently: true }); I(x); x.clearRect(0, 0, w, h);
  x.setTransform(d.zoom, 0, 0, d.zoom, d.px, d.py); x.imageSmoothingEnabled = d.zoom < 2; x.drawImage(d.sel, 0, 0);
  const data = x.getImageData(0, 0, w, h).data, e = [];
  for (let y = 0; y < h; y++) { let i = y * w * 4 + 3;
    for (let xx = 0; xx < w; xx++, i += 4) { if (data[i] < 128) continue;
      if ((xx > 0 && data[i - 4] < 128) || (xx < w - 1 && data[i + 4] < 128) || (y > 0 && data[i - w * 4] < 128) || (y < h - 1 && data[i + w * 4] < 128)) e.push(y * w + xx); } }
  antsEdges = Int32Array.from(e);
  if (!antsCv) antsCv = L.mk(w, h); if (antsCv.width !== w || antsCv.height !== h) { antsCv.width = w; antsCv.height = h; }
  antsImg = new ImageData(w, h);
}
function paintAnts() {
  if (!antsEdges || !antsImg) return;
  const w = antsImg.width, u = new Uint32Array(antsImg.data.buffer);
  for (let k = 0; k < antsEdges.length; k++) { const i = antsEdges[k], x = i % w, y = (i / w) | 0; u[i] = ((x + y + antsPhase) & 7) < 4 ? 0xff000000 : 0xffffffff; }
  L.cx(antsCv).putImageData(antsImg, 0, 0);
}
L.drawOverlay = () => {
  if (!octx) return; const W = over.width, H = over.height;
  I(octx); octx.clearRect(0, 0, W, H); if (!L.doc) return;
  if (antsDirty) buildAnts();
  if (antsEdges && antsEdges.length) { paintAnts(); octx.imageSmoothingEnabled = false; octx.drawImage(antsCv, 0, 0, W, H); }
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (L.overlayHook) L.overlayHook(octx);
};
L.on('sel', () => { antsDirty = true; L.drawOverlay(); });

L.initView = () => {
  view = L.$('#view'); over = L.$('#overlay'); vctx = L.cx(view, { alpha: false }); octx = L.cx(over);
  new ResizeObserver(() => L.resize()).observe(L.$('#viewport'));
  setInterval(() => { if (antsEdges && antsEdges.length && !document.hidden) { antsPhase = (antsPhase + 1) & 7; L.drawOverlay(); } }, 140);
  L.resize();
};
})();
