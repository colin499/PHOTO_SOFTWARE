'use strict';
/* Lumen — UI widgets: sliders, parameter forms, curves/levels, dialogs, menus, panels, option bar */
(() => {
const L = window.L, el = L.el, FX = L.FX;
const fmt = (v, step) => { const dp = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3; return (+v).toFixed(dp); };

/* ---------- slider row ---------- */
L.rangeRow = (u, get, set) => {
  const log = u.log && u.min > 0, step = u.step || 1;
  const toS = v => log ? Math.log(v / u.min) / Math.log(u.max / u.min) * 1000 : v, fromS = s => log ? u.min * Math.pow(u.max / u.min, s / 1000) : +s;
  const snap = v => L.clamp(Math.round(v / step) * step, u.min, u.max);
  const sl = el('input', { type: 'range', min: log ? 0 : u.min, max: log ? 1000 : u.max, step: log ? 1 : step, value: toS(get()) });
  const num = el('input', { type: 'text', class: 'num', value: fmt(get(), step), title: 'Type a value and press Enter' });
  const lab = el('span', { class: 'rl', title: 'Double-click to reset' }, u.label);
  const row = el('label', { class: 'rr' }, el('div', { class: 'rr-top' }, lab, el('span', { class: 'rv' }, num, u.unit ? el('i', null, u.unit) : null)), sl);
  const upd = v => { sl.value = toS(v); num.value = fmt(v, step); };
  sl.addEventListener('input', () => { const v = snap(fromS(sl.value)); num.value = fmt(v, step); set(v, false); });
  sl.addEventListener('change', () => set(snap(fromS(sl.value)), true));
  num.addEventListener('change', () => { const v = snap(parseFloat(num.value) || 0); upd(v); set(v, false); set(v, true); });
  num.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); num.blur(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const v = snap((parseFloat(num.value) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)); upd(v); set(v, true); } e.stopPropagation(); });
  lab.addEventListener('dblclick', e => { e.preventDefault(); if (u.def != null) { upd(u.def); set(u.def, false); set(u.def, true); } });
  row.update = () => upd(get());
  return row;
};

/* ---------- curves widget ---------- */
const drawHist = (c, H, w, h, ch) => { if (!H) return; const a = ch === 'rgb' ? H.l : H[ch]; let mx = 1; for (let i = 1; i < 255; i++) mx = Math.max(mx, a[i]); c.fillStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.moveTo(0, h); for (let i = 0; i < 256; i++) c.lineTo(i / 255 * w, h - Math.min(1, a[i] / mx) * h); c.lineTo(w, h); c.fill(); };
L.curvesWidget = (p, change, ctx = {}) => {
  let ch = 'rgb', drag = -1; const S = 240, cv = el('canvas', { width: S * 2, height: S * 2, class: 'curve', style: `width:${S}px;height:${S}px` }), c = cv.getContext('2d');
  const COL = { rgb: '#fff', r: '#ff5a5a', g: '#5fdc6a', b: '#6aa2ff' };
  const draw = () => { c.setTransform(2, 0, 0, 2, 0, 0); c.fillStyle = '#1e1e20'; c.fillRect(0, 0, S, S); drawHist(c, ctx.hist, S, S, ch);
    c.strokeStyle = 'rgba(255,255,255,.1)'; c.lineWidth = 1; c.beginPath(); for (let i = 1; i < 4; i++) { c.moveTo(i * S / 4, 0); c.lineTo(i * S / 4, S); c.moveTo(0, i * S / 4); c.lineTo(S, i * S / 4); } c.moveTo(0, S); c.lineTo(S, 0); c.stroke();
    for (const k of ['r', 'g', 'b', 'rgb']) { if (k !== ch && p[k].length === 2 && p[k][0][0] === 0 && p[k][0][1] === 0 && p[k][1][0] === 255 && p[k][1][1] === 255) continue; const lut = L.curveLut(p[k]); c.strokeStyle = COL[k]; c.globalAlpha = k === ch ? 1 : 0.4; c.lineWidth = k === ch ? 1.6 : 1; c.beginPath(); for (let i = 0; i < 256; i++) { const x = i / 255 * S, y = S - lut[i] / 255 * S; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
    c.globalAlpha = 1; c.fillStyle = COL[ch]; for (const [x, y] of p[ch]) { c.beginPath(); c.arc(x / 255 * S, S - y / 255 * S, 4, 0, 6.2832); c.fill(); } };
  const pos = e => { const r = cv.getBoundingClientRect(); return [L.clamp((e.clientX - r.left) / S * 255, 0, 255), L.clamp(255 - (e.clientY - r.top) / S * 255, 0, 255)]; };
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); const [x, y] = pos(e), pts = p[ch] = p[ch].map(q => q.slice()); drag = pts.findIndex(q => Math.hypot(q[0] - x, q[1] - y) < 12);
    if (drag < 0) { pts.push([Math.round(x), Math.round(y)]); pts.sort((a, b) => a[0] - b[0]); drag = pts.findIndex(q => q[0] === Math.round(x) && q[1] === Math.round(y)); } draw(); change('curve', false); });
  cv.addEventListener('pointermove', e => { if (drag < 0) return; const [x, y] = pos(e), pts = p[ch], lo = drag > 0 ? pts[drag - 1][0] + 2 : 0, hi = drag < pts.length - 1 ? pts[drag + 1][0] - 2 : 255; pts[drag] = [Math.round(L.clamp(x, lo, hi)), Math.round(y)]; draw(); change('curve', false); });
  cv.addEventListener('pointerup', () => { if (drag >= 0) { drag = -1; change('curve', true); } });
  cv.addEventListener('dblclick', e => { const [x, y] = pos(e), pts = p[ch], i = pts.findIndex(q => Math.hypot(q[0] - x, q[1] - y) < 12); if (i >= 0 && pts.length > 2) { p[ch] = pts.filter((_, k) => k !== i); draw(); change('curve', true); } });
  const sel = el('select', { onchange: () => { ch = sel.value; draw(); } }, [['rgb', 'RGB (brightness)'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']].map(([v, t]) => el('option', { value: v }, t)));
  const presets = { 'Preset…': null, 'Linear (reset)': [[0, 0], [255, 255]], 'More contrast': [[0, 0], [64, 48], [192, 208], [255, 255]], 'Strong contrast': [[0, 0], [64, 36], [192, 222], [255, 255]], 'Brighter': [[0, 0], [128, 158], [255, 255]], 'Darker': [[0, 0], [128, 98], [255, 255]], 'Faded (matte)': [[0, 32], [64, 72], [255, 245]], 'Negative': [[0, 255], [255, 0]] };
  const pre = el('select', { onchange: () => { const v = presets[pre.value]; pre.selectedIndex = 0; if (v) { p[ch] = v.map(q => q.slice()); draw(); change('curve', true); } } }, Object.keys(presets).map(k => el('option', null, k)));
  draw();
  const w = el('div', { class: 'cw' }, el('div', { class: 'row2' }, sel, pre), cv, el('div', { class: 'hintline' }, 'Click the line to add a point and drag it. Up = brighter, down = darker. Double-click a point to remove it.'));
  w.update = draw; return w;
};
L.levelsWidget = (p, change, ctx = {}) => {
  let ch = 'rgb'; const W = 240, Hh = 80, cv = el('canvas', { width: W * 2, height: Hh * 2, class: 'curve', style: `width:${W}px;height:${Hh}px` }), c = cv.getContext('2d'), rows = el('div');
  const draw = () => { c.setTransform(2, 0, 0, 2, 0, 0); c.fillStyle = '#1e1e20'; c.fillRect(0, 0, W, Hh); drawHist(c, ctx.hist, W, Hh, ch); const a = p[ch]; c.fillStyle = '#fff'; for (const [v, col] of [[a[0], '#000'], [a[2], '#fff']]) { c.fillStyle = col; c.strokeStyle = '#888'; c.beginPath(); c.moveTo(v / 255 * W, Hh - 10); c.lineTo(v / 255 * W - 5, Hh); c.lineTo(v / 255 * W + 5, Hh); c.closePath(); c.fill(); c.stroke(); } };
  const build = () => { rows.textContent = ''; const mk = (label, i, min, max, step, def) => L.rangeRow({ label, min, max, step, def }, () => p[ch][i], (v, fin) => { const a = p[ch] = p[ch].slice(); a[i] = v; if (i === 0 && a[2] <= v) a[2] = v + 1; if (i === 2 && a[0] >= v) a[0] = v - 1; draw(); change('levels', fin); });
    rows.append(mk('Black point (shadows)', 0, 0, 253, 1, 0), mk('Midtones (gamma)', 1, 0.1, 5, 0.01, 1), mk('White point (highlights)', 2, 2, 255, 1, 255), el('div', { class: 'phead' }, 'Output'), mk('Output black', 3, 0, 255, 1, 0), mk('Output white', 4, 0, 255, 1, 255)); };
  const sel = el('select', { onchange: () => { ch = sel.value; build(); draw(); } }, [['rgb', 'RGB (all)'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']].map(([v, t]) => el('option', { value: v }, t)));
  build(); draw(); const w = el('div', { class: 'cw' }, sel, cv, rows); w.update = () => { build(); draw(); }; return w;
};

/* ---------- generic parameter form ---------- */
L.paramUI = (spec, p, change, ctx = {}) => {
  const root = el('div', { class: 'pui' + (ctx.inline ? ' inline' : '') }), ups = [];
  for (const u of spec) {
    if (u.type === 'head') root.append(el('div', { class: 'phead' }, u.label));
    else if (u.type === 'button') root.append(el('button', { class: 'btn' + (u.primary ? ' primary' : ''), onclick: u.act }, u.label));
    else if (u.type === 'check') { const i = el('input', { type: 'checkbox' }); i.checked = !!p[u.k]; i.addEventListener('change', () => { p[u.k] = i.checked; change(u.k, true); }); root.append(el('label', { class: 'chk' }, i, u.label)); ups.push(() => { i.checked = !!p[u.k]; }); }
    else if (u.type === 'select') { const s = el('select', null, u.opts.map(([v, t]) => { const o = el('option', { value: v }, t); if (u.font) o.style.fontFamily = v; return o; })); s.value = p[u.k]; s.addEventListener('change', () => { p[u.k] = s.value; change(u.k, true); s.blur(); }); root.append(el('label', { class: 'sel' }, el('span', null, u.label), s)); ups.push(() => { s.value = p[u.k]; }); }
    else if (u.type === 'color') { const i = el('input', { type: 'color', value: p[u.k] }); i.addEventListener('input', () => { p[u.k] = i.value; change(u.k, false); }); i.addEventListener('change', () => change(u.k, true)); root.append(el('label', { class: 'sel' }, el('span', null, u.label), i)); }
    else if (u.type === 'gradient') { const s = el('select', null, el('option', { value: '' }, 'Current'), L.GRADS.map(([v, t]) => el('option', { value: v }, t))); s.addEventListener('change', () => { if (s.value) { p[u.k] = L.gradStops(s.value); change(u.k, true); } }); root.append(el('label', { class: 'sel' }, el('span', null, u.label), s)); }
    else if (u.type === 'text') { const i = el('input', { type: 'text', value: p[u.k] }); i.addEventListener('input', () => { p[u.k] = i.value; }); i.addEventListener('keydown', e => e.stopPropagation()); root.append(el('label', { class: 'sel' }, el('span', null, u.label), i)); }
    else if (u.type === 'curves') { const w = L.curvesWidget(p, change, ctx); root.append(w); ups.push(w.update); }
    else if (u.type === 'levels') { const w = L.levelsWidget(p, change, ctx); root.append(w); ups.push(w.update); }
    else { const r = L.rangeRow(u, () => p[u.k], (v, fin) => { p[u.k] = v; change(u.k, fin); }); root.append(r); ups.push(r.update); }
  }
  root.update = () => ups.forEach(f => f());
  return root;
};

/* ---------- dialogs ---------- */
const stack = [];
L.dialog = ({ title, body, ok, cancel, okLabel = 'OK', cancelLabel = 'Cancel', noCancel, cls = '', center }) => {
  const okB = el('button', { class: 'btn primary' }, okLabel), caB = noCancel ? null : el('button', { class: 'btn' }, cancelLabel), head = el('div', { class: 'dlg-t' }, title);
  const dlg = el('div', { class: 'dlg ' + cls }, head, el('div', { class: 'dlg-b' }, body), el('div', { class: 'dlg-f' }, caB, okB));
  L.$('#dialogs').append(dlg); L.modal++;
  const vp = L.$('#viewport').getBoundingClientRect();
  if (center) { dlg.style.left = Math.max(10, (innerWidth - dlg.offsetWidth) / 2) + 'px'; dlg.style.top = Math.max(10, (innerHeight - dlg.offsetHeight) / 2.4) + 'px'; }
  else { dlg.style.left = Math.max(10, vp.right - dlg.offsetWidth - 16) + 'px'; dlg.style.top = (vp.top + 12) + 'px'; }
  let closed = false; const h = { close(isOk) { if (closed) return; closed = true; dlg.remove(); L.modal--; stack.splice(stack.indexOf(h), 1); const f = isOk ? ok : cancel; if (f) f(); L.setCursor && L.setCursor(); } };
  okB.addEventListener('click', () => h.close(true)); if (caB) caB.addEventListener('click', () => h.close(false));
  head.addEventListener('pointerdown', e => { head.setPointerCapture(e.pointerId); const sx = e.clientX - dlg.offsetLeft, sy = e.clientY - dlg.offsetTop; const mv = ev => { dlg.style.left = L.clamp(ev.clientX - sx, -dlg.offsetWidth + 80, innerWidth - 80) + 'px'; dlg.style.top = L.clamp(ev.clientY - sy, 0, innerHeight - 40) + 'px'; }; head.addEventListener('pointermove', mv); head.addEventListener('pointerup', () => head.removeEventListener('pointermove', mv), { once: true }); });
  stack.push(h); L.setCursor && L.setCursor(); return h;
};
L.topDialog = () => stack[stack.length - 1];
L.form = (title, spec, vals, onOK, o = {}) => { const p = { ...vals }; const body = el('div', null, o.note ? el('p', { class: 'note' }, o.note) : null, L.paramUI(spec, p, (k, f) => o.change && o.change(p, k, f))); return L.dialog({ title, body, ok: () => onOK(p), cancel: o.cancel, okLabel: o.okLabel, center: o.center !== false }); };
L.message = (title, html, okLabel = 'OK') => L.dialog({ title, body: el('div', { class: 'msg', html }), noCancel: true, okLabel, center: true, cls: 'wide' });

/* filter / adjustment dialog with live preview on the canvas */
const lastP = {};
L.fxDialog = id => {
  const l = L.fxCheck(); if (!l) return; const f = FX[id];
  if (!f.ui.length) return L.applyFx(id, L.fxDefaults(id));
  L.cancelModes(); const p = lastP[id] && !f.def ? { ...lastP[id] } : L.fxDefaults(id);
  L.pf = { layerId: l.id, type: id, params: p, on: true };
  const prev = el('input', { type: 'checkbox' }); prev.checked = true; prev.addEventListener('change', () => { L.pf.on = prev.checked; L.redraw(); });
  const ui = L.paramUI(f.ui, p, () => L.redraw(), { hist: L.histOf(l.canvas) });
  const reset = el('button', { class: 'btn small', onclick: () => { Object.assign(p, L.fxDefaults(id)); ui.update(); L.redraw(); } }, 'Reset');
  L.dialog({ title: f.name, body: el('div', null, ui, el('div', { class: 'row2 mt' }, el('label', { class: 'chk' }, prev, 'Preview'), reset), L.doc.sel ? el('p', { class: 'note' }, 'Only the selected area will change.') : null),
    ok: () => { L.pf = null; lastP[id] = { ...p }; L.busy('Applying ' + f.name + '…', async () => L.applyFx(id, p)); }, cancel: () => { L.pf = null; L.redraw(); } });
  L.redraw();
};

/* ---------- menus ---------- */
const keymap = {};
L.buildMenus = menus => {
  const bar = L.$('#menus'); let open = null;
  const closeAll = () => { if (open) { open.classList.remove('open'); open = null; } };
  const keyLabel = k => k.split('+').map(s => ({ mod: '⌘', shift: '⇧', alt: '⌥', backspace: '⌫', enter: '↩' }[s] || s.toUpperCase())).join('');
  const mkItems = items => el('div', { class: 'menu' }, items.map(it => {
    if (it === '-') return el('div', { class: 'sep' });
    if (it.sub) return el('div', { class: 'mi has-sub' }, el('span', null, it.label), el('span', { class: 'k' }, '▸'), mkItems(it.sub));
    if (it.key) keymap[it.key] = it.act;
    return el('div', { class: 'mi', onclick: e => { e.stopPropagation(); closeAll(); it.act(); } }, el('span', null, it.label), it.key ? el('span', { class: 'k' }, keyLabel(it.key)) : null);
  }));
  for (const m of menus) { const root = el('div', { class: 'mroot' }, el('span', { class: 'mlabel' }, m.label), mkItems(m.items));
    root.addEventListener('pointerdown', e => { if (e.target.closest('.menu')) return; e.preventDefault(); if (open === root) closeAll(); else { closeAll(); open = root; root.classList.add('open'); } });
    root.addEventListener('pointerenter', () => { if (open && open !== root) { closeAll(); open = root; root.classList.add('open'); } });
    bar.append(root); }
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.mroot')) closeAll(); });
};
L.keyAct = e => { const k = (e.metaKey || e.ctrlKey ? 'mod+' : '') + (e.shiftKey ? 'shift+' : '') + (e.altKey ? 'alt+' : '') + (e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.code.startsWith('Digit') ? e.code.slice(5) : e.key.toLowerCase()); return keymap[k]; };
L.contextMenu = (e, items) => { e.preventDefault(); const old = L.$('#ctx'); if (old) old.remove(); const m = el('div', { id: 'ctx', class: 'menu ctx' }, items.filter(Boolean).map(it => it === '-' ? el('div', { class: 'sep' }) : el('div', { class: 'mi', onclick: () => { m.remove(); it.act(); } }, it.label)));
  document.body.append(m); m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 6) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 6) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#ctx')) m.remove(); }, { once: true }), 0); };

/* ---------- toolbar ---------- */
const IC = {
  move: 'M10 2v16M2 10h16M10 2L7 5M10 2l3 3M10 18l-3-3M10 18l3-3M2 10l3-3M2 10l3 3M18 10l-3-3M18 10l-3 3', rect: 'M3 4h14v12H3z', ellipse: 'M10 4a7 6 0 1 0 0 12a7 6 0 1 0 0-12z',
  lasso: 'M10 3c-4 0-7 2.2-7 5s3 5 7 5 7-2.2 7-5-3-5-7-5zM6.5 12.5c-2 1-2 3.500 0 3.500s2-2 0-2.500c-2-.5-3 2-2 4', poly: 'M3 15L6 4l9 3 2 8-8 2z', wand: 'M3 17L12 8M13 2v3M13 9.500v2M9.500 6H7M19 6h-3M16.500 2.500l-1.500 1.500M16.500 9.500L15 8',
  quick: 'M8 13a5 5 0 1 0 0-10a5 5 0 0 0 0 10zM11.500 11.500L17 17M8 6v4M6 8h4', crop: 'M5 1v14h14M1 5h14v14', dropper: 'M13 3l4 4-2 2-4-4zM11.500 5.500L3 14v3h3l8.500-8.500',
  spot: 'M4 12l8-8a2.800 2.800 0 0 1 4 4l-8 8a2.800 2.800 0 0 1-4-4zM8 8l4 4', heal: 'M3 11l7-7a2.800 2.800 0 0 1 4 4l-7 7a2.800 2.800 0 0 1-4-4zM7 7l4 4M15 12v6M12 15h6', stamp: 'M8 3h4v3l-1 3h3a2 2 0 0 1 2 2v2H4v-2a2 2 0 0 1 2-2h3L8 6zM4 16.500h12',
  brush: 'M17 3c-3 1-8 6-9 9l2 2c3-1 8-6 7-11zM7.500 13c-2 0-3 1.500-3 3 0 1-1 1.500-2 1.500 1 1 5 1.500 6-2', eraser: 'M12 3l5 5-8 8H5l-3-3zM7 8l5 5M4 17.500h14', gradient: 'M3 4h14v12H3zM6.500 4v12M10 4v12M13.500 4v12',
  bucket: 'M9 3l7 7-6 6-7-7zM3.500 9.500h12M16.500 12.500c1 1.500 1.500 2.500 1.500 3.300a1.600 1.600 0 0 1-3.200 0c0-.8.7-1.800 1.700-3.300z', drop: 'M10 2c3 4 5 6.500 5 9a5 5 0 0 1-10 0c0-2.500 2-5 5-9z', tri: 'M10 3l7 14H3z',
  finger: 'M8 17V8a1.500 1.500 0 0 1 3 0v4l4 1a2 2 0 0 1 1.500 2.200L16 18M5 12c0-2 1-3 3-3', dodge: 'M10 10a4.500 4.500 0 1 0 0-9a4.500 4.500 0 0 0 0 9zM10 10v9', burn: 'M5 11c0-4.500 2-8 5-8s5 3.500 5 8v2H5zM8 13v5M12 13v5',
  sponge: 'M3 6.500h14v8H3zM6.500 9.500v.1M10 11.500v.1M13.500 9.500v.1M8 12.500v.1M12 8.500v.1', text: 'M4 5.500V3h12v2.500M10 3v14M7 17h6', shape: 'M3 3h9v9H3zM13 17a4 4 0 1 0 0-8a4 4 0 0 0 0 8z',
  hand: 'M6 10.500V5a1.200 1.200 0 0 1 2.400 0v4.500V3.500a1.200 1.200 0 0 1 2.400 0V9.500 4.500a1.200 1.200 0 0 1 2.400 0V10.500 7a1.200 1.200 0 0 1 2.400 0v6c0 3-2 5-5 5s-4-1-6-5l-1.500-3a1.200 1.200 0 0 1 2-1.200z', zoom: 'M8.500 14a5.500 5.500 0 1 0 0-11a5.500 5.500 0 0 0 0 11zM12.500 12.500L18 18M6 8.500h5M8.500 6v5',
};
L.icon = (n, dashed) => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"${dashed ? ' stroke-dasharray="2.2 2.2"' : ''}><path d="${IC[n] || IC.rect}"/></svg>`;
const ORDER = ['move', '-', 'marquee', 'ellipse', 'lasso', 'polylasso', 'wand', 'quick', '-', 'crop', 'eyedropper', '-', 'spot', 'heal', 'clone', '-', 'brush', 'eraser', 'gradient', 'bucket', '-', 'dodge', 'burn', 'sponge', 'blurtool', 'sharpentool', 'smudge', '-', 'text', 'shape', '-', 'hand', 'zoom'];
L.buildToolbar = () => {
  const bar = L.$('#toolbar'), tip = L.$('#tip'); let grid = el('div', { class: 'tgrid' }); bar.append(grid);
  for (const id of ORDER) { if (id === '-') { grid = el('div', { class: 'tgrid' }); bar.append(grid); continue; } const t = L.tools[id];
    const b = el('button', { class: 'tool', 'data-tool': id, html: L.icon(t.icon, id === 'marquee' || id === 'ellipse'), onclick: () => L.setTool(id) });
    b.addEventListener('pointerenter', () => { const r = b.getBoundingClientRect(); tip.innerHTML = `<b>${t.name}</b>${t.key ? ` <kbd>${t.key.toUpperCase()}</kbd>` : ''}<br>${t.hint || ''}`; tip.hidden = false; tip.style.left = (r.right + 8) + 'px'; tip.style.top = Math.min(r.top, innerHeight - 90) + 'px'; });
    b.addEventListener('pointerleave', () => { tip.hidden = true; }); grid.append(b); }
  const fg = el('div', { id: 'sw-fg', title: 'Foreground colour (what you paint with). Click to change it in the Colour panel.', onclick: () => { L.colorTarget = 'fg'; L.emit('color'); } }), bg = el('div', { id: 'sw-bg', title: 'Background colour', onclick: () => { L.colorTarget = 'bg'; L.emit('color'); } });
  bar.append(el('div', { id: 'swatches' }, bg, fg, el('button', { id: 'sw-swap', title: 'Swap colours (X)', onclick: () => L.swapColors() }, '⇄'), el('button', { id: 'sw-reset', title: 'Black & white (D)', onclick: () => L.resetColors() }, '◩')));
  L.on('tool', () => { for (const b of bar.querySelectorAll('.tool')) b.classList.toggle('on', b.dataset.tool === L.toolId); L.$('#st-hint').textContent = L.tools[L.toolId].hint || ''; });
};
L.swapColors = () => { const t = L.fg; L.fg = L.bg; L.bg = t; L.emit('color'); };
L.resetColors = () => { L.fg = '#000000'; L.bg = '#ffffff'; L.emit('color'); };

/* ---------- options bar ---------- */
L.buildOptbar = () => {
  const bar = L.$('#optbar');
  const render = () => { bar.textContent = ''; const t = L.tools[L.toolId];
    if (L.xf && !L.xf.move) { const x = L.xf, num = (label, get, set) => { const i = el('input', { type: 'text', class: 'num wide', value: get() }); i.addEventListener('change', () => set(parseFloat(i.value) || 0)); i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); e.stopPropagation(); }); return el('label', { class: 'sel' }, el('span', null, label), i); };
      bar.append(el('b', { class: 'tname' }, 'Free Transform'), num('W %', () => (x.sx * 100).toFixed(1), v => L.xfSet({ sx: v / 100 || 0.01 })), num('H %', () => (x.sy * 100).toFixed(1), v => L.xfSet({ sy: v / 100 || 0.01 })), num('Rotate °', () => (x.rot * 180 / Math.PI).toFixed(1), v => L.xfSet({ rot: v * Math.PI / 180 })),
        el('button', { class: 'btn', onclick: () => { L.xfSet({ sx: -L.xf.sx }); render(); } }, 'Flip ↔'), el('button', { class: 'btn', onclick: () => { L.xfSet({ sy: -L.xf.sy }); render(); } }, 'Flip ↕'),
        el('span', { class: 'ohint' }, 'Drag corners to resize (Shift = free), drag outside to rotate.'), el('button', { class: 'btn', onclick: L.cancelTransform }, '✕ Cancel'), el('button', { class: 'btn primary', onclick: L.commitTransform }, '✓ Apply'));
      return; }
    bar.append(el('span', { class: 'ticon', html: L.icon(t.icon) }), el('b', { class: 'tname' }, t.name));
    if (t.opts.length) bar.append(L.paramUI(t.opts, L.O[L.toolId], k => { if (t.optChanged) t.optChanged(k); L.setCursor(); L.drawOverlay(); }, { inline: true }));
  };
  let q = 0; const later = () => { if (!q) q = requestAnimationFrame(() => { q = 0; render(); }); };
  L.on('opt', later); L.on('tool', later); L.on('xf', later);
};

/* ---------- panels ---------- */
L.buildPanels = () => {
  /* colour */
  const sv = L.$('#sv'), svc = sv.getContext('2d'), hue = L.$('#hue'), hex = L.$('#hex'); let hsv = [0, 0, 0]; L.colorTarget = 'fg';
  const curHex = () => L.colorTarget === 'fg' ? L.fg : L.bg;
  const drawSV = () => { const w = sv.width, h = sv.height; svc.fillStyle = `hsl(${hsv[0] * 360},100%,50%)`; svc.fillRect(0, 0, w, h); let g = svc.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); svc.fillStyle = g; svc.fillRect(0, 0, w, h); g = svc.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000'); svc.fillStyle = g; svc.fillRect(0, 0, w, h);
    const x = hsv[1] * w, y = (1 - hsv[2]) * h; svc.strokeStyle = hsv[2] > 0.5 ? '#000' : '#fff'; svc.lineWidth = 2; svc.beginPath(); svc.arc(x, y, 6, 0, 6.2832); svc.stroke(); };
  const sync = () => { const [r, g, b] = L.hexToRgb(curHex()), n = L.rgb2hsv(r, g, b); if (n[1] > 0.001 && n[2] > 0.001) hsv = n; else hsv = [hsv[0], n[1], n[2]]; hue.value = hsv[0] * 360; if (document.activeElement !== hex) hex.value = curHex().toUpperCase(); drawSV();
    L.$('#sw-fg').style.background = L.fg; L.$('#sw-bg').style.background = L.bg; L.$('#sw-fg').classList.toggle('on', L.colorTarget === 'fg'); L.$('#sw-bg').classList.toggle('on', L.colorTarget === 'bg'); L.$('#coltarget').textContent = L.colorTarget === 'fg' ? 'Foreground colour' : 'Background colour'; };
  const push = () => { const h = L.rgbToHex(...L.hsv2rgb(hsv[0], hsv[1], hsv[2])); if (L.colorTarget === 'fg') L.fg = h; else L.bg = h; L.emit('color'); };
  const svPick = e => { const r = sv.getBoundingClientRect(); hsv[1] = L.clamp((e.clientX - r.left) / r.width, 0, 1); hsv[2] = 1 - L.clamp((e.clientY - r.top) / r.height, 0, 1); push(); };
  sv.addEventListener('pointerdown', e => { sv.setPointerCapture(e.pointerId); svPick(e); sv.onpointermove = svPick; }); sv.addEventListener('pointerup', () => { sv.onpointermove = null; });
  hue.addEventListener('input', () => { hsv[0] = hue.value / 360; if (hsv[1] < 0.01) hsv[1] = 1; if (hsv[2] < 0.01) hsv[2] = 1; push(); });
  hex.addEventListener('change', () => { let v = hex.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) { v = L.rgbToHex(...L.hexToRgb(v)); if (L.colorTarget === 'fg') L.fg = v; else L.bg = v; L.emit('color'); } hex.blur(); });
  hex.addEventListener('keydown', e => { if (e.key === 'Enter') hex.blur(); e.stopPropagation(); });
  const pal = L.$('#palette'); for (const c of ['#000000', '#444444', '#888888', '#cccccc', '#ffffff', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#5e35b1', '#d81b60', '#6d4c41', '#f5d0b5', '#8d5524']) pal.append(el('i', { style: 'background:' + c, title: c, onclick: () => { if (L.colorTarget === 'fg') L.fg = c; else L.bg = c; L.emit('color'); } }));
  L.on('color', sync); sync();

  /* histogram */
  const hc = L.$('#histo'), hx = hc.getContext('2d'); let hT = 0, small;
  L.on('painted', acc => { const now = performance.now(); if (now - hT < 300 || !L.doc) return; hT = now; if (!small) small = L.mk(160, 120); const sx = L.cx(small, { willReadFrequently: true }); const dpr = acc.width / L.viewSize()[0], d = L.doc;
    const x0 = Math.max(0, d.px * dpr), y0 = Math.max(0, d.py * dpr), x1 = Math.min(acc.width, (d.px + d.w * d.zoom) * dpr), y1 = Math.min(acc.height, (d.py + d.h * d.zoom) * dpr); if (x1 - x0 < 2 || y1 - y0 < 2) return;
    sx.clearRect(0, 0, 160, 120); sx.drawImage(acc, x0, y0, x1 - x0, y1 - y0, 0, 0, 160, 120); const dd = sx.getImageData(0, 0, 160, 120).data, R = new Uint32Array(256), Gc = new Uint32Array(256), B = new Uint32Array(256);
    for (let i = 0; i < dd.length; i += 4) if (dd[i + 3] > 128) { R[dd[i]]++; Gc[dd[i + 1]]++; B[dd[i + 2]]++; }
    let mx = 1; for (let i = 2; i < 254; i++) mx = Math.max(mx, R[i], Gc[i], B[i]); const w = hc.width, h = hc.height; hx.clearRect(0, 0, w, h); hx.globalCompositeOperation = 'lighter';
    for (const [a, col] of [[R, '#e04848'], [Gc, '#3fb950'], [B, '#4f7dff']]) { hx.fillStyle = col; hx.beginPath(); hx.moveTo(0, h); for (let i = 0; i < 256; i++) hx.lineTo(i / 255 * w, h - Math.min(1, a[i] / mx) * h); hx.lineTo(w, h); hx.fill(); } hx.globalCompositeOperation = 'source-over'; });

  /* layers */
  const list = L.$('#layers'), blend = L.$('#l-blend'), opWrap = L.$('#l-opacity'); let liveOp = false;
  for (const b of L.BLENDS) blend.append(b ? el('option', { value: b[0] }, b[1]) : el('option', { disabled: true }, '──────────'));
  blend.addEventListener('change', () => { const v = blend.value; L.layerProp('Blend Mode', l => { l.blend = v; }); blend.blur(); });
  const opRow = L.rangeRow({ label: 'Opacity', min: 0, max: 100, step: 1, unit: '%', def: 100 }, () => { const l = L.doc && L.active(); return l ? Math.round(l.opacity * 100) : 100; }, (v, fin) => { const l = L.doc && L.active(); if (!l) return; if (!liveOp) { L.hist.begin('Opacity'); liveOp = true; } l.opacity = v / 100; L.redraw(); if (fin) { liveOp = false; L.hist.commit(); } });
  opWrap.append(opRow);
  const thumb = (cv, x, y, d, mask) => { const t = el('canvas', { width: 44, height: 44, class: 'thumb' + (mask ? ' mask' : '') }), c = t.getContext('2d'), s = 44 / Math.max(d.w, d.h), ox = (44 - d.w * s) / 2, oy = (44 - d.h * s) / 2;
    if (mask) { c.fillStyle = '#fff'; c.fillRect(ox, oy, d.w * s, d.h * s); c.save(); c.beginPath(); c.rect(ox, oy, d.w * s, d.h * s); c.clip(); c.fillStyle = '#000'; c.globalCompositeOperation = 'source-over'; const m = L.mk(44, 44), mc = L.cx(m); mc.fillRect(0, 0, 44, 44); mc.globalCompositeOperation = 'destination-out'; mc.fillRect(ox + x * s, oy + y * s, cv.width * s, cv.height * s); mc.globalCompositeOperation = 'source-over'; const inv = L.mk(44, 44), ic = L.cx(inv); ic.fillRect(ox + x * s, oy + y * s, cv.width * s, cv.height * s); ic.globalCompositeOperation = 'destination-out'; ic.drawImage(cv, ox + x * s, oy + y * s, cv.width * s, cv.height * s); c.drawImage(inv, 0, 0); c.restore(); }
    else if (cv) { c.save(); c.beginPath(); c.rect(ox, oy, d.w * s, d.h * s); c.clip(); c.imageSmoothingQuality = 'medium'; c.drawImage(cv, ox + x * s, oy + y * s, cv.width * s, cv.height * s); c.restore(); }
    return t; };
  let dragId = null;
  const render = () => { list.textContent = ''; const d = L.doc; if (!d) return; const a = L.active();
    blend.value = a ? a.blend : 'source-over'; blend.disabled = !a || a.type === 'adjust'; opRow.update(); L.$('#l-lock').checked = !!(a && a.locked);
    for (let i = d.layers.length - 1; i >= 0; i--) { const l = d.layers[i], on = l.id === d.activeId;
      const eye = el('button', { class: 'eye' + (l.visible ? '' : ' off'), title: 'Show / hide this layer', onclick: e => { e.stopPropagation(); L.layerProp(l.visible ? 'Hide Layer' : 'Show Layer', q => { q.visible = !q.visible; }, l.id); } }, l.visible ? '👁' : '·');
      const th = l.type === 'adjust' ? el('div', { class: 'thumb adj', title: 'Adjustment layer' }, '◐') : l.type === 'text' ? el('div', { class: 'thumb adj' }, 'T') : thumb(l.canvas, l.x, l.y, d);
      if (on && !d.editMask) th.classList.add('sel'); th.addEventListener('click', () => { if (d.editMask) { d.editMask = false; L.emit('layers'); } });
      let mt = null; if (l.mask) { mt = thumb(l.mask, l.mx, l.my, d, true); if (on && (d.editMask || l.type === 'adjust')) mt.classList.add('sel'); if (!l.maskOn) mt.classList.add('off'); mt.title = 'Layer mask — click to paint on it (black hides, white shows). Shift-click to disable.';
        mt.addEventListener('click', e => { e.stopPropagation(); if (e.shiftKey) return L.layerProp('Toggle Mask', q => { q.maskOn = !q.maskOn; }, l.id); d.activeId = l.id; d.editMask = true; L.emit('layers'); }); }
      const name = el('span', { class: 'lname' }, l.name); name.addEventListener('dblclick', e => { e.stopPropagation(); const i2 = el('input', { type: 'text', value: l.name, class: 'rename' }); name.replaceWith(i2); i2.focus(); i2.select(); const done = () => { const v = i2.value.trim(); if (v && v !== l.name) L.layerProp('Rename Layer', q => { q.name = v; }, l.id); else render(); }; i2.addEventListener('blur', done); i2.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') i2.blur(); if (ev.key === 'Escape') { i2.value = l.name; i2.blur(); } }); });
      const row = el('div', { class: 'lrow' + (on ? ' on' : ''), draggable: 'true' }, eye, th, mt, el('div', { class: 'lmeta' }, name, el('span', { class: 'lsub' }, [l.raw ? 'RAW' : null, l.type === 'adjust' ? 'adjustment' : l.type === 'text' ? 'text' : null, l.fx ? 'fx' : null, l.locked ? '🔒' : null, l.opacity < 1 ? Math.round(l.opacity * 100) + '%' : null].filter(Boolean).join(' · '))));
      row.addEventListener('click', () => { if (d.activeId !== l.id) { L.cancelModes(); d.activeId = l.id; d.editMask = false; L.emit('layers'); L.emit('opt'); } });
      row.addEventListener('dblclick', () => { if (l.raw && L.openDevelop) L.openDevelop(); else if (l.type === 'text') { L.setTool('text'); L.toast('Click the text in the photo to edit it.'); } });
      row.addEventListener('dragstart', e => { dragId = l.id; e.dataTransfer.effectAllowed = 'move'; }); row.addEventListener('dragover', e => { if (dragId == null) return; e.preventDefault(); const r = row.getBoundingClientRect(); row.classList.toggle('dtop', e.clientY < r.top + r.height / 2); row.classList.toggle('dbot', e.clientY >= r.top + r.height / 2); });
      row.addEventListener('dragleave', () => row.classList.remove('dtop', 'dbot')); row.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); const top = row.classList.contains('dtop'); row.classList.remove('dtop', 'dbot'); if (dragId == null || dragId === l.id) return; const from = L.layerIndex(dragId); let to = L.layerIndex(l.id); to = top ? to : to - 1; if (from > to) to += 1; const id = dragId; dragId = null; L.layerMove(id, to); });
      row.addEventListener('contextmenu', e => { d.activeId = l.id; L.emit('layers'); L.contextMenu(e, [{ label: 'Duplicate Layer', act: L.layerDup }, { label: 'Delete Layer', act: L.layerDel }, '-', l.raw && { label: 'Edit RAW Development…', act: () => L.openDevelop() }, { label: 'Layer Style (shadow, stroke, glow)…', act: () => L.act.layerStyle() }, l.type === 'text' && { label: 'Rasterize Text', act: L.rasterize }, '-',
        !l.mask && { label: 'Add Layer Mask', act: () => L.maskAdd('show') }, l.mask && { label: 'Invert Mask', act: L.maskInvert }, l.mask && l.canvas && { label: 'Apply Mask', act: L.maskApply }, l.mask && { label: 'Delete Mask', act: L.maskDel }, '-', { label: 'Merge Down', act: L.mergeDown }, { label: 'Merge Visible', act: L.mergeVisible }, { label: 'Flatten Image', act: L.flattenImage }]); });
      list.append(row); }
  };
  let lq = 0; L.on('layers', () => { if (!lq) lq = requestAnimationFrame(() => { lq = 0; render(); props(); }); });
  L.$('#l-lock').addEventListener('change', e => L.layerProp(e.target.checked ? 'Lock Layer' : 'Unlock Layer', l => { l.locked = e.target.checked; }));
  list.addEventListener('dragover', e => e.preventDefault());

  /* properties */
  const pr = L.$('#props'); let propKey = null;
  const props = () => { const d = L.doc, l = d && L.active(), key = l ? l.id + ':' + l.type + ':' + (l.adj ? l.adj.type : '') + ':' + d.undo.length + ':' + !!l.raw : 'none'; if (key === propKey) return; propKey = key; pr.textContent = '';
    if (!d) { pr.append(el('p', { class: 'note' }, 'Open a photo to get started.')); return; }
    if (!l) return;
    if (l.type === 'adjust') { const f = FX[l.adj.type], p = JSON.parse(JSON.stringify(l.adj.params)); let live = false;
      if (!f.ui.length) pr.append(el('p', { class: 'note' }, f.name + ' has no settings. Lower the layer opacity to reduce the effect.'));
      pr.append(L.paramUI(f.ui, p, (k, fin) => { if (!live) { L.hist.begin('Edit ' + f.name); live = true; } l.adj = { type: l.adj.type, params: JSON.parse(JSON.stringify(p)) }; L.redraw(); if (fin) { live = false; L.hist.commit(); propKey = L.active().id + ':adjust:' + l.adj.type + ':' + d.undo.length + ':false'; } }, {}));
      pr.append(el('p', { class: 'note' }, 'This is an adjustment layer: it changes everything below it without altering your photo. Paint black on its mask to hide the effect in places.')); }
    else if (l.raw) pr.append(el('p', { class: 'note' }, 'RAW photo — exposure, white balance and colour can be re-edited at any time with full quality.'), el('button', { class: 'btn primary', onclick: () => L.openDevelop() }, 'Edit RAW development…'));
    else if (l.type === 'text') pr.append(el('p', { class: 'note' }, 'Text layer. Pick the Text tool (T) and click the text to edit it, or change font and size in the bar at the top.'));
    else pr.append(el('p', { class: 'note' }, `${d.w} × ${d.h} px · ${(d.w * d.h / 1e6).toFixed(1)} MP`), el('div', { class: 'row2' }, el('button', { class: 'btn', onclick: () => L.openDevelop() }, 'Develop (Camera Raw)…'), el('button', { class: 'btn', onclick: () => L.auto('tone') }, 'Auto Tone')));
  };
  L.on('history', () => { propKey = null; });

  /* history */
  const hl = L.$('#history');
  L.on('history', () => { hl.textContent = ''; const d = L.doc; if (!d) return; const n = d.undo.length;
    hl.append(el('div', { class: 'hrow' + (n === 0 ? ' on' : ''), onclick: () => L.hist.goto(0) }, 'Open'));
    d.undo.forEach((e, i) => hl.append(el('div', { class: 'hrow' + (i === n - 1 ? ' on' : ''), onclick: () => L.hist.goto(i + 1) }, e.name)));
    d.redo.slice().reverse().forEach((e, i) => hl.append(el('div', { class: 'hrow future', onclick: () => L.hist.goto(n + i + 1) }, e.name)));
    const on = hl.querySelector('.on'); if (on) hl.scrollTop = Math.max(0, on.offsetTop - hl.offsetTop - hl.clientHeight + on.offsetHeight + 24); });

  /* tabs + status */
  const tabs = L.$('#tabs');
  L.on('docs', () => { tabs.textContent = ''; for (const d of L.docs) tabs.append(el('div', { class: 'tab' + (d === L.doc ? ' on' : ''), onclick: () => { if (d !== L.doc) L.setDoc(d); } }, el('span', null, d.name + (d.saved ? '' : ' •')), el('button', { title: 'Close', onclick: e => { e.stopPropagation(); L.act.close(d); } }, '×')));
    L.$('#welcome').hidden = !!L.doc; document.title = (L.doc ? L.doc.name + ' — ' : '') + 'Lumen Photo Editor'; stat(); });
  const stat = () => { const d = L.doc; L.$('#st-zoom').textContent = d ? Math.round(d.zoom * 100) + '%' : ''; L.$('#st-size').textContent = d ? `${d.w} × ${d.h} px` : ''; };
  L.on('view', stat);
};
})();
