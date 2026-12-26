'use strict';
/* Sol — opening, saving, exporting; RAW decoding (LibRaw), PSD (ag-psd), project files */
(() => {
const L = window.L;
const RAW_EXT = ['raf', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'dng', 'orf', 'ori', 'rw2', 'raw', 'rwl', 'pef', 'ptx', 'srw', 'x3f', '3fr', 'fff', 'iiq', 'erf', 'mef', 'mos', 'mrw', 'kdc', 'dcr', 'gpr', 'dcs', 'k25', 'rwz', 'bay', 'cap', 'eip'];
L.RAW_EXT = RAW_EXT;
const ext = n => (n.split('.').pop() || '').toLowerCase();
const base = n => n.replace(/\.[^.]+$/, '');
const toBlob = (cv, type, q) => new Promise(r => cv.toBlob(r, type, q));

/* ---------- RAW ---------- */
let LibRawP = null;
L.decodeRaw = async bytes => {
  if (!LibRawP) LibRawP = import('../vendor/libraw/index.js').then(m => m.default);
  const LibRaw = await LibRawP, raw = new LibRaw();
  try {
    await raw.open(bytes.slice(), { outputBps: 16, gamm: [1, 1], noAutoBright: true, useCameraWb: true, outputColor: 1, userQual: 3, highlight: 0 });
    let meta = null; try { meta = await raw.metadata(false); } catch (e) { /* optional */ }
    const img = await raw.imageData(); let data = img.data, w = img.width, h = img.height;
    if (!data || !w || !h) throw new Error('empty image');
    if (!(data instanceof Uint16Array) || img.colors !== 3) { /* normalise unusual outputs to 16-bit RGB */
      const n = w * h, out = new Uint16Array(n * 3), c = img.colors || 3, k = data instanceof Uint16Array ? 1 : 257;
      for (let i = 0; i < n; i++) { out[i * 3] = data[i * c] * k; out[i * 3 + 1] = data[i * c + (c > 1 ? 1 : 0)] * k; out[i * 3 + 2] = data[i * c + (c > 2 ? 2 : 0)] * k; } data = out; }
    return { data, w, h, meta };
  } finally { try { raw.dispose(); } catch (e) { /* ignore */ } }
};
const metaLine = m => { if (!m) return ''; const p = []; const cam = [m.camera_make, m.camera_model].filter(Boolean).join(' '); if (cam) p.push(cam);
  if (m.focal_len) p.push(Math.round(m.focal_len) + ' mm'); if (m.aperture) p.push('f/' + (+m.aperture).toFixed(1).replace(/\.0$/, '')); if (m.shutter) p.push(m.shutter >= 1 ? m.shutter.toFixed(1) + ' s' : '1/' + Math.round(1 / m.shutter) + ' s'); if (m.iso_speed) p.push('ISO ' + Math.round(m.iso_speed)); return p.join(' · '); };
/* fallback: largest JPEG preview embedded in the RAW file */
const embeddedJpeg = L.embeddedJpeg = async bytes => { const offs = []; for (let i = 0; i < bytes.length - 3 && offs.length < 16; i++) if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) offs.push(i);
  let best = null; for (const o of offs) { try { const bm = await createImageBitmap(new Blob([bytes.subarray(o)], { type: 'image/jpeg' })); if (!best || bm.width * bm.height > best.width * best.height) best = bm; } catch (e) { /* not a full jpeg */ } } return best; };
const openRaw = async file => {
  const bytes = new Uint8Array(await file.arrayBuffer()); let r = null, err = null;
  await L.busy(`Decoding RAW file ${file.name}… (about 10–20 seconds for a 26 MP photo)`, async () => { try { r = await L.decodeRaw(bytes); } catch (e) { err = e; console.warn('RAW decode failed', e); } });
  if (r) return L.openDevelop({ raw: { data: r.data, w: r.w, h: r.h }, name: file.name, bytes, meta: metaLine(r.meta) });
  const bm = await embeddedJpeg(bytes);
  if (bm) { const cv = L.mk(bm.width, bm.height); L.cx(cv).drawImage(bm, 0, 0); L.newDocFromCanvas(cv, base(file.name)); L.toast('This RAW format could not be fully decoded, so the camera’s embedded JPEG preview was opened instead.', 8000); }
  else L.toast('Sorry — could not read ' + file.name + (err ? ' (' + (err.message || err) + ')' : ''), 7000);
};

/* ---------- open ---------- */
const bitmapCanvas = async blob => { const bm = await createImageBitmap(blob, { imageOrientation: 'from-image' }); const cv = L.mk(bm.width, bm.height); L.cx(cv).drawImage(bm, 0, 0); bm.close && bm.close(); return cv; };
L.openFiles = async (files, asLayer) => {
  for (const file of files) {
    const e = ext(file.name);
    try {
      if (e === 'sol' || e === 'lumen') await loadProject(file);
      else if (e === 'psd') await loadPsd(file);
      else if (RAW_EXT.includes(e)) { if (asLayer) L.toast('RAW files open as their own document.'); await openRaw(file); }
      else { const cv = await bitmapCanvas(file);
        if (asLayer && L.doc) { const d = L.doc, k = Math.min(1, d.w / cv.width, d.h / cv.height); let c2 = cv; if (k < 1) { c2 = L.mk(cv.width * k, cv.height * k); const c = L.cx(c2); c.imageSmoothingQuality = 'high'; c.drawImage(cv, 0, 0, c2.width, c2.height); } L.pasteCanvas(c2, null, null, base(file.name)); }
        else L.newDocFromCanvas(cv, base(file.name)); }
    } catch (er) { console.error(er); L.toast(`Could not open ${file.name}. ` + (e === 'heic' || e === 'heif' ? 'HEIC photos are not supported — export as JPEG first.' : e === 'tif' || e === 'tiff' ? 'TIFF is not supported yet.' : 'The format is not supported.'), 7000); }
  }
};
L.pickFiles = asLayer => { const i = L.$('#file'); i.value = ''; i.onchange = () => L.openFiles([...i.files], asLayer); i.click(); };

/* ---------- save helpers ---------- */
L.saveBlob = async (blob, name, desc, mime, exts, path) => {
  if (window.solNative) {   // Mac app: a normal macOS save window, written straight to disk. Returns the path.
    const p = await window.solNative.save({ name, desc, exts, path: path || '', data: await blob.arrayBuffer() });
    if (!p) return false; L.toast('Saved ' + p.replace(/^\/Users\/[^/]+\//, '~/'), 5000); return p;
  }
  if (window.showSaveFilePicker) { try { const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: desc, accept: { [mime]: exts } }] }); const w = await h.createWritable(); await w.write(blob); await w.close(); L.toast('Saved ' + h.name); return true; } catch (e) { if (e.name === 'AbortError') return false; console.warn(e); } }
  const a = L.el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); L.toast('Saved to your Downloads folder: ' + name); return true;
};
L.exportImage = async o => { if (L.textEdit && L.commitText) L.commitText();
  const d = L.doc; if (!d) return;
  await L.busy('Exporting…', async () => {
    let cv = L.flatten(d); const k = o.scale || 1;
    if (k !== 1 || o.format === 'jpeg') { const n = L.mk(Math.max(1, d.w * k), Math.max(1, d.h * k)), c = L.cx(n); if (o.format === 'jpeg') { c.fillStyle = '#fff'; c.fillRect(0, 0, n.width, n.height); } c.imageSmoothingQuality = 'high'; c.drawImage(cv, 0, 0, n.width, n.height); cv = n; }
    const mime = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[o.format], e = { jpeg: '.jpg', png: '.png', webp: '.webp' }[o.format];
    const blob = await toBlob(cv, mime, o.quality / 100); if (!blob) throw new Error('Export failed (image may be too large)');
    await L.saveBlob(blob, d.name + e, o.format.toUpperCase() + ' image', mime, [e]);
  });
};

/* ---------- project files (.lumen): everything, including layers, masks and the original RAW ---------- */
const MAGIC = 'LUMEN1\n';
L.saveProject = async saveAs => { if (L.textEdit && L.commitText) L.commitText();
  const d = L.doc; if (!d) return;
  await L.busy('Saving project…', async () => {
    const blobs = [], add = async cv => { blobs.push(await toBlob(cv, 'image/png')); return blobs.length - 1; };
    const layers = []; for (const l of d.layers) layers.push({ ...l, canvas: l.canvas ? await add(l.canvas) : null, mask: l.mask ? await add(l.mask) : null });
    const raws = {}; for (const k in d.raws) { if (!d.layers.some(l => l.raw && l.raw.key === k)) continue; const r = d.raws[k]; blobs.push(new Blob([r.bytes])); raws[k] = { w: r.w, h: r.h, fileName: r.fileName, meta: r.meta, bytes: blobs.length - 1 }; }
    const head = new TextEncoder().encode(JSON.stringify({ v: 1, name: d.name, w: d.w, h: d.h, activeId: d.activeId, layers, raws, blobs: blobs.map(b => b.size) }));
    const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length, true);
    const ok = await L.saveBlob(new Blob([MAGIC, len, head, ...blobs]), d.name + '.sol', 'Sol project', 'application/octet-stream', ['.sol'], saveAs ? '' : d.path);
    if (ok) { if (typeof ok === 'string') { d.path = ok; d.name = base(ok.split('/').pop()); } d.saved = true; L.emit('docs'); }
  });
};
const loadProject = file => L.busy('Opening project…', async () => {
  const buf = await file.arrayBuffer(), u8 = new Uint8Array(buf); if (new TextDecoder().decode(u8.subarray(0, 7)) !== MAGIC) throw new Error('Not a Sol project file');
  const hl = new DataView(buf).getUint32(7, true), head = JSON.parse(new TextDecoder().decode(u8.subarray(11, 11 + hl))); let off = 11 + hl; const parts = head.blobs.map(n => { const p = u8.subarray(off, off + n); off += n; return p; });
  const d = L.newDoc(head.name || base(file.name), head.w, head.h); { const fp = file.solPath || (window.solNative ? window.solNative.pathOf(file) : ''); if (fp && /\.sol$/i.test(fp)) { d.path = fp; d.name = base(file.name); } }
  for (const l of head.layers) { const nl = L.newLayer({ ...l, id: L.uid() }); nl.canvas = l.canvas != null ? await bitmapCanvas(new Blob([parts[l.canvas]], { type: 'image/png' })) : null; nl.mask = l.mask != null ? await bitmapCanvas(new Blob([parts[l.mask]], { type: 'image/png' })) : null; if (l.id === head.activeId) d.activeId = nl.id; d.layers.push(nl); }
  for (const k in head.raws) { const r = head.raws[k]; d.raws[k] = { w: r.w, h: r.h, fileName: r.fileName, meta: r.meta, bytes: parts[r.bytes].slice(), data: null }; }
  if (!d.activeId && d.layers.length) d.activeId = d.layers[d.layers.length - 1].id; L.addDoc(d);
});

/* ---------- PSD ---------- */
const PSB = { 'normal': 'source-over', 'multiply': 'multiply', 'screen': 'screen', 'overlay': 'overlay', 'darken': 'darken', 'lighten': 'lighten', 'color dodge': 'color-dodge', 'color burn': 'color-burn', 'hard light': 'hard-light', 'soft light': 'soft-light', 'difference': 'difference', 'exclusion': 'exclusion', 'hue': 'hue', 'saturation': 'saturation', 'color': 'color', 'luminosity': 'luminosity', 'linear dodge': 'lighter' };
const loadPsd = file => L.busy('Opening Photoshop file…', async () => {
  const psd = window.agPsd.readPsd(await file.arrayBuffer()), d = L.newDoc(base(file.name), psd.width, psd.height);
  const walk = (kids, hidden) => { for (const k of kids || []) { if (k.children) walk(k.children, hidden || k.hidden); else if (k.canvas) d.layers.push(L.newLayer({ name: k.name || 'Layer', canvas: k.canvas, x: k.left || 0, y: k.top || 0, opacity: k.opacity == null ? 1 : k.opacity, visible: !(hidden || k.hidden), blend: PSB[k.blendMode] || 'source-over' })); } };
  walk(psd.children, false);
  if (!d.layers.length && psd.canvas) d.layers.push(L.newLayer({ name: 'Background', canvas: psd.canvas }));
  if (!d.layers.length) throw new Error('No readable layers'); d.activeId = d.layers[d.layers.length - 1].id; L.addDoc(d);
  L.toast('Photoshop file opened. Adjustment layers, effects and editable text from Photoshop are not imported.', 6000);
});
L.exportPsd = () => { if (L.textEdit && L.commitText) L.commitText(); const d = L.doc; if (!d) return; return L.busy('Writing Photoshop file…', async () => {
  const inv = Object.fromEntries(Object.entries(PSB).map(([a, b]) => [b, a]));
  const children = d.layers.filter(l => l.canvas).map(l => ({ name: l.name, left: l.x, top: l.y, canvas: l.canvas, opacity: l.opacity, hidden: !l.visible, blendMode: inv[l.blend] || 'normal' }));
  const buf = window.agPsd.writePsd({ width: d.w, height: d.h, children, canvas: L.copyCanvas(L.flatten(d)) });
  await L.saveBlob(new Blob([buf]), d.name + '.psd', 'Photoshop document', 'image/vnd.adobe.photoshop', ['.psd']);
  if (d.layers.some(l => l.type === 'adjust' || l.mask || l.fx)) L.toast('Note: adjustment layers, masks and layer styles are not written as editable items in the PSD (the flattened preview includes them).', 8000);
}); };

/* ---------- drag & drop, paste ---------- */
L.initIO = () => {
  const drop = L.$('#drop');
  window.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.hidden = false; } });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) drop.hidden = true; });
  window.addEventListener('drop', e => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); drop.hidden = true;
    const files = [...e.dataTransfer.files], entries = [...e.dataTransfer.items].map(i => i.kind === 'file' && i.webkitGetAsEntry ? i.webkitGetAsEntry() : null), di = entries.findIndex(en => en && en.isDirectory);
    if (di >= 0) return L.libraryDrop(entries[di], files[di]);   // a folder: browse it in the Library
    L.closeLibrary(); L.openFiles(files, e.shiftKey); });
  window.addEventListener('paste', async e => { if (e.target.matches && e.target.matches('input,textarea')) return; if (L.modal) return; e.preventDefault();
    if (L.clip && L.clip.own) return L.paste();
    const it = [...(e.clipboardData ? e.clipboardData.items : [])].find(i => i.type.startsWith('image/')); if (!it) return L.paste();
    try { const cv = await bitmapCanvas(it.getAsFile()); if (L.doc) L.pasteCanvas(cv, null, null); else L.newDocFromCanvas(cv, 'Pasted'); } catch (er) { L.toast('Could not paste that image.'); } });
  window.addEventListener('copy', e => { if (e.target.matches && e.target.matches('input,textarea')) return; if (L.modal || !L.doc) return; e.preventDefault(); L.copy(e.shiftKey); });
  window.addEventListener('cut', e => { if (e.target.matches && e.target.matches('input,textarea')) return; if (L.modal || !L.doc) return; e.preventDefault(); L.copy(false, true); });
  window.addEventListener('blur', () => { if (L.clip) L.clip.own = false; });
  if (window.solNative) { window.solNative.onOpen(f => { const file = new File([f.data], f.name); file.solPath = f.path; L.openFiles([file], false); }); window.solNative.ready(); }
  window.addEventListener('beforeunload', e => { if (L.docs.some(d => !d.saved)) { e.preventDefault(); e.returnValue = ''; } });
};
})();
