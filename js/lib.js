'use strict';
/* Sol — Library: browse the photos on a camera card or in a folder, and pick some to edit */
(() => {
const L = window.L, el = L.el;
const N = window.solNative && window.solNative.lib;   // Mac app: cards, folders and thumbnails come from the app shell
const PLAIN = ['jpg', 'jpeg', 'png', 'webp', 'gif'], THUMB = 480, MAX_OPEN = 12;
const ext = n => (n.split('.').pop() || '').toLowerCase();
const S = { cards: [], folders: [], src: null, photos: [], tiles: [], sel: new Set(), cur: -1, anchor: -1, sort: 'new', size: 180, open: false, token: 0, prev: false };
let root, side, grid, title, count, status, openB, prevBox, prevImg, prevCap, prevL, prevR, io = null;

/* ---------- photos ---------- */
/* raw: [{ p: path, s: bytes, t: modified ms, file? }] -> one entry per picture; a RAW and its JPEG twin share a tile */
const build = raw => {
  const by = new Map(), out = [];
  for (const it of raw) { const i = it.p.lastIndexOf('/'), name = it.p.slice(i + 1), e = ext(name), key = it.p.slice(0, it.p.length - e.length - 1).toLowerCase();
    if (!by.has(key)) by.set(key, []); by.get(key).push({ ...it, name, e, dir: it.p.slice(0, Math.max(i, 0)), raw: L.RAW_EXT.includes(e) }); }
  for (const g of by.values()) { const r = g.find(x => x.raw), j = g.find(x => !x.raw);
    if (g.length === 2 && r && j) out.push({ main: r, thumb: j, also: j, badge: r.e.toUpperCase() + ' + ' + j.e.toUpperCase() });
    else for (const x of g) out.push({ main: x, thumb: x, also: null, badge: x.e.toUpperCase() }); }
  return out;
};
const dayKey = t => { const d = new Date(t); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
const dayLabel = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
const sortPhotos = () => { const byName = (a, b) => a.main.p.localeCompare(b.main.p, undefined, { numeric: true });
  S.photos.sort(S.sort === 'name' ? byName : S.sort === 'old' ? (a, b) => a.main.t - b.main.t || byName(a, b) : (a, b) => b.main.t - a.main.t || byName(a, b)); };

/* ---------- thumbnails ---------- */
const thumbUrl = (it, s) => '__thumb?s=' + s + '&p=' + encodeURIComponent(it.p) + '&v=' + Math.round(it.t);
/* browser (no app shell): make thumbnails here, a few at a time, as tiles scroll into view */
const jobs = []; let busyJobs = 0;
const pump = () => { while (busyJobs < 3 && jobs.length) { const j = jobs.shift(); busyJobs++; j().finally(() => { busyJobs--; pump(); }); } };
const localThumb = async it => {
  if (it.url) return it.url;
  const bm = it.raw ? await L.embeddedJpeg(new Uint8Array(await it.file.arrayBuffer())) : await createImageBitmap(it.file, { imageOrientation: 'from-image' });
  if (!bm) throw new Error('no preview');
  const k = Math.min(1, THUMB / Math.max(bm.width, bm.height)), cv = L.mk(bm.width * k, bm.height * k), c = L.cx(cv); c.imageSmoothingQuality = 'high'; c.drawImage(bm, 0, 0, cv.width, cv.height); bm.close && bm.close();
  return (it.url = URL.createObjectURL(await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82))));
};
const freeUrls = () => { for (const ph of S.photos) for (const it of [ph.main, ph.also]) if (it && it.url) URL.revokeObjectURL(it.url); jobs.length = 0; };

/* ---------- grid ---------- */
const tile = (ph, i) => {
  const img = el('img', { alt: '', decoding: 'async', draggable: 'false' });
  const t = el('div', { class: 'lb-tile', 'data-i': i, title: ph.main.name + (ph.also ? ' + ' + ph.also.name : '') },
    el('div', { class: 'lb-pic' }, el('span', { class: 'lb-ph' }, ph.main.e.toUpperCase()), img), el('div', { class: 'lb-cap' }, el('span', { class: 'lb-name' }, ph.main.name.replace(/\.[^.]+$/, '')), el('span', { class: 'lb-badge' }, ph.badge)));
  img.addEventListener('load', () => t.classList.add('ok')); img.addEventListener('error', () => t.classList.add('bad'));
  if (N) { img.loading = 'lazy'; img.src = thumbUrl(ph.thumb, THUMB); } else { t._img = img; t._ph = ph; io.observe(t); }
  return t;
};
const empty = (...kids) => { grid.textContent = ''; grid.append(el('div', { class: 'lb-empty' }, ...kids)); };
const render = () => {
  if (io) io.disconnect(); grid.textContent = ''; S.tiles = []; grid.scrollTop = 0;
  if (!S.photos.length) return empty(el('p', null, 'No photos were found in “' + S.src.name + '”.'), el('p', { class: 'note' }, 'Sol looks for camera RAW files, JPEG, PNG, WebP and GIF, including in sub-folders.'));
  const keyOf = ph => S.sort === 'name' ? ph.main.dir : dayKey(ph.main.t), base = S.src.path || '';
  const labelOf = ph => S.sort === 'name' ? (ph.main.dir.startsWith(base) ? ph.main.dir.slice(base.length).replace(/^\//, '') : ph.main.dir) || S.src.name : dayLabel(ph.main.t);
  let key = null, box = null, n = null, c = 0;
  S.photos.forEach((ph, i) => { const k = keyOf(ph);
    if (k !== key || !box) { key = k; c = 0; n = el('span', null, ''); box = el('div', { class: 'lb-grid' }); grid.append(el('h3', { class: 'lb-day' }, labelOf(ph), n), box); }
    const t = tile(ph, i); box.append(t); S.tiles.push(t); n.textContent = ++c + (c === 1 ? ' photo' : ' photos'); });
  paintSel();
};
const paintSel = () => { S.tiles.forEach((t, i) => { t.classList.toggle('sel', S.sel.has(i)); t.classList.toggle('cur', i === S.cur); });
  const n = S.sel.size; openB.disabled = !n; openB.textContent = n > 1 ? `Edit ${n} photos` : 'Edit photo';
  status.textContent = !S.photos.length ? '' : n ? `${n} selected · Enter or double-click to edit · Space for a big preview, then click or ← → to go through them all` : 'Click a photo to select it, double-click to edit. Space or Preview shows it big — then click or use ← → to go through them all.'; };
const select = (i, mode) => { if (i < 0 || i >= S.photos.length) return;
  if (mode === 'toggle') { S.sel.has(i) ? S.sel.delete(i) : S.sel.add(i); S.anchor = i; }
  else if (mode === 'range' && S.anchor >= 0) { S.sel.clear(); for (let k = Math.min(S.anchor, i); k <= Math.max(S.anchor, i); k++) S.sel.add(k); }
  else { S.sel.clear(); S.sel.add(i); S.anchor = i; }
  S.cur = i; paintSel(); S.tiles[i].scrollIntoView({ block: 'nearest' }); if (S.prev) showPrev(); };
/* arrow keys: the tile in the next / previous row that sits closest to the current column */
const step = (dx, dy) => { let i = S.cur; if (i < 0) return S.photos.length ? 0 : -1; if (dx) return L.clamp(i + dx, 0, S.photos.length - 1);
  const r = S.tiles[i].getBoundingClientRect(); let best = -1, bd = 1e9, row = null;
  for (let k = i + dy; k >= 0 && k < S.tiles.length; k += dy) { const q = S.tiles[k].getBoundingClientRect(); if (Math.abs(q.top - r.top) < 2) continue; if (row == null) row = q.top; if (Math.abs(q.top - row) > 2) break; const d = Math.abs(q.left - r.left); if (d < bd) { bd = d; best = k; } }
  return best < 0 ? i : best; };

/* ---------- big preview ---------- */
const showPrev = () => { const ph = S.photos[S.cur]; if (!ph) return hidePrev(); S.prev = true; prevBox.hidden = false;
  const small = S.tiles[S.cur].querySelector('img').currentSrc; prevBox.style.backgroundImage = small ? `url("${small}")` : '';
  prevImg.src = N ? thumbUrl(ph.thumb, 2048) : small || ''; prevCap.textContent = `${ph.main.name}${ph.also ? '  +  ' + ph.also.name : ''}   ·   ${new Date(ph.main.t).toLocaleString()}   ·   ${(ph.main.s / 1e6).toFixed(1)} MB   ·   ${S.cur + 1} of ${S.photos.length}`;
  prevL.disabled = S.cur <= 0; prevR.disabled = S.cur >= S.photos.length - 1;
  if (N) for (const d of [1, -1]) { const nx = S.photos[S.cur + d]; if (nx) new Image().src = thumbUrl(nx.thumb, 2048); } };   // warm up the neighbours so clicking through is instant
const go = d => { const i = S.cur + d; if (i >= 0 && i < S.photos.length) select(i, ''); };
const hidePrev = () => { S.prev = false; prevBox.hidden = true; prevImg.removeAttribute('src'); };

/* ---------- sources ---------- */
const head = () => { title.textContent = S.src ? 'Library — ' + S.src.name : 'Library'; count.textContent = S.photos.length ? S.photos.length + (S.photos.length === 1 ? ' photo' : ' photos') : ''; };
const same = (a, b) => a && b && (a.path ? a.path === b.path : a === b);
const drawSide = () => { side.textContent = '';
  const row = (src, icon) => el('div', { class: 'lb-src' + (same(S.src, src) ? ' on' : ''), title: src.path || src.name, onclick: () => load(src) }, el('i', null, icon), el('span', null, src.name));
  side.append(el('h2', null, 'SD cards'));
  if (S.cards.length) for (const c of S.cards) side.append(row({ kind: 'card', ...c }, '▣'));
  else side.append(el('p', { class: 'note' }, N ? 'None connected. Plug in your camera’s card and its photos appear here.' : 'Cards are detected in the Sol Mac app. Here, choose or drop the card’s folder instead.'));
  side.append(el('h2', null, 'Folders'));
  const fs = S.folders.slice(); if (S.src && S.src.kind === 'folder' && !fs.some(f => same(f, S.src))) fs.unshift(S.src);
  for (const f of fs) side.append(row(f.kind ? f : { kind: 'folder', ...f }, '▤'));
  side.append(el('button', { class: 'btn', onclick: () => L.libraryPick() }, 'Choose folder…'), el('p', { class: 'note' }, 'Or drag a folder of photos into this window.')); };
const welcome = () => empty(el('h3', null, 'Nothing to show yet'), el('p', null, N ? 'Plug in your camera’s SD card — its photos appear here on their own.' : 'Choose a folder of photos to browse.'), el('p', null, 'Or drag a folder of photos into this window.'), el('button', { class: 'btn primary big', onclick: () => L.libraryPick() }, 'Choose folder…'));
const load = async src => {
  const tk = ++S.token; hidePrev(); freeUrls(); S.src = src; S.photos = []; S.sel.clear(); S.cur = S.anchor = -1; drawSide(); head(); paintSel();
  empty(el('div', { class: 'spin' }), el('p', null, 'Reading “' + src.name + '”…'));
  let raw = src.files || null; if (!raw && N) { try { raw = await N.list(src.path); } catch (e) { raw = null; } }
  if (tk !== S.token) return;
  if (!raw) { S.src = null; drawSide(); head(); return empty(el('p', null, 'Could not read “' + src.name + '”.'), el('p', { class: 'note' }, src.kind === 'card' ? 'Is the card still connected?' : 'The folder may have been moved or deleted.')); }
  S.photos = build(raw); sortPhotos(); head(); render();
  if (N && src.kind === 'folder') S.folders = await N.folders().catch(() => S.folders), drawSide();
};

/* ---------- opening ---------- */
const openSel = async other => {
  const list = [...S.sel].sort((a, b) => a - b).map(i => S.photos[i]); if (!list.length) return;
  if (list.length > MAX_OPEN) return L.toast(`That is ${list.length} photos — open up to ${MAX_OPEN} at a time.`, 5000);
  const before = L.docs.length; L.closeLibrary();
  for (const ph of list) { const it = other && ph.also ? ph.also : ph.main; let file = it.file || null;
    if (!file) { let r = null; await L.busy('Reading ' + it.name + '…', async () => { r = await N.read(it.p); }); if (r) { file = new File([r.data], r.name); file.solPath = r.path; } }
    if (!file) { L.toast('Could not read ' + it.name + (S.src && S.src.kind === 'card' ? ' — is the card still connected?' : '.'), 6000); continue; }
    await L.openFiles([file], false); }
  if (L.docs.length === before && !L.modal) show();   // nothing was opened (e.g. Develop was cancelled): back to the photos
};

/* ---------- show / hide ---------- */
const onKey = e => {
  if (!S.open || L.modal > 1 || (e.target.matches && e.target.matches('select'))) return;   // a dialog or Develop is on top
  const mod = e.metaKey || e.ctrlKey, k = e.key, done = () => { e.preventDefault(); e.stopPropagation(); };
  if (k === 'Escape') { done(); return S.prev ? hidePrev() : L.closeLibrary(); }
  if (mod && e.shiftKey && e.code === 'KeyO') { done(); return L.closeLibrary(); }
  if (k === ' ') { done(); return S.prev ? hidePrev() : S.cur >= 0 && showPrev(); }
  if (k === 'Enter') { done(); return openSel(); }
  if (mod && e.code === 'KeyA') { done(); S.sel = new Set(S.photos.keys()); return paintSel(); }
  if (k.startsWith('Arrow')) { done(); const i = step(k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0); return select(i, e.shiftKey ? 'range' : ''); }
};
const show = () => { if (S.open) return; if (L.cancelModes) L.cancelModes(); S.open = true; root.hidden = false; L.modal++; };
L.closeLibrary = () => { if (!S.open) return; hidePrev(); S.open = false; root.hidden = true; L.modal--; L.setCursor && L.setCursor(); };
L.openLibrary = src => { show(); if (src) return load(src); if (!S.src) { if (S.cards.length) return load({ kind: 'card', ...S.cards[0] }); drawSide(); head(); welcome(); } };
L.toggleLibrary = () => { if (S.open) return L.closeLibrary(); if (L.modal) return; L.openLibrary(); };
L.libraryPick = async () => {
  if (L.modal > (S.open ? 1 : 0)) return;
  if (N) { const f = await N.pick(); if (f) L.openLibrary({ kind: 'folder', ...f }); return; }
  const i = el('input', { type: 'file', webkitdirectory: true, multiple: true }); i.onchange = () => { const fl = [...i.files]; if (!fl.length) return; const name = (fl[0].webkitRelativePath || '').split('/')[0] || 'Folder'; L.openLibrary(fromFiles(name, fl.map(f => ({ file: f, p: f.webkitRelativePath || f.name })))); }; i.click();
};
const fromFiles = (name, list) => ({ kind: 'folder', name, files: list.filter(x => !x.file.name.startsWith('.') && (PLAIN.includes(ext(x.file.name)) || L.RAW_EXT.includes(ext(x.file.name)))).map(x => ({ p: x.p, s: x.file.size, t: x.file.lastModified, file: x.file })) });
/* a folder dropped on the window (entry: FileSystemDirectoryEntry, file: its File object) */
L.libraryDrop = async (entry, file) => {
  if (L.modal > (S.open ? 1 : 0)) return L.toast('Finish what is open first, then drop the folder again.');
  if (N) { const p = window.solNative.pathOf(file), f = p && await N.add(p); if (f) return L.openLibrary({ kind: 'folder', ...f }); return L.toast('Could not open that folder.'); }
  const out = [], walk = async (en, depth) => { if (en.isFile) return out.push({ file: await new Promise((r, j) => en.file(r, j)), p: en.fullPath.replace(/^\//, '') });
    if (depth > 6) return; const rd = en.createReader(); for (;;) { const part = await new Promise((r, j) => rd.readEntries(r, j)); if (!part.length) break; for (const c of part) if (!c.name.startsWith('.')) await walk(c, depth + 1); } };
  L.openLibrary({ kind: 'folder', name: entry.name, files: [] }); try { await walk(entry, 0); } catch (e) { console.warn(e); }
  load(fromFiles(entry.name, out));
};

const onCards = cards => {
  const added = cards.filter(c => !S.cards.some(o => o.path === c.path)); S.cards = cards;
  if (S.src && S.src.kind === 'card' && !cards.some(c => c.path === S.src.path)) { const gone = S.src.name; S.token++; hidePrev(); S.src = null; S.photos = []; S.sel.clear(); S.cur = -1; head(); paintSel(); empty(el('p', null, 'The card “' + gone + '” was removed.'), el('p', { class: 'note' }, 'Photos you already opened stay open in the editor.')); }
  drawSide(); if (!added.length) return;
  const src = { kind: 'card', ...added[0] };
  if (S.open) { if (L.modal === 1) load(src); }                       // already browsing: show the new card
  else if (!L.modal && !L.docs.length) L.openLibrary(src);           // nothing open yet: go straight to the card
  else L.toast(`SD card “${src.name}” connected — File ▸ Library (⇧⌘O) shows its photos.`, 8000);   // never interrupt an edit
};

L.initLibrary = () => {
  root = L.$('#library');
  title = el('b', null, 'Library'); count = el('span', { class: 'lb-count' }); status = el('span', { class: 'lb-status' });
  const sort = el('select', { title: 'Order of the photos', onchange: () => { S.sort = sort.value; sort.blur(); if (S.src) { const keep = [...S.sel].map(i => S.photos[i]); sortPhotos(); S.sel = new Set(keep.map(p => S.photos.indexOf(p))); S.cur = S.anchor = -1; hidePrev(); render(); } } }, [['new', 'Newest first'], ['old', 'Oldest first'], ['name', 'By folder and name']].map(([v, t]) => el('option', { value: v }, t)));
  const size = el('input', { type: 'range', min: 110, max: 420, value: S.size, title: 'Thumbnail size', class: 'lb-size' }); size.addEventListener('input', () => root.style.setProperty('--lb', size.value + 'px')); size.addEventListener('keydown', e => e.stopPropagation());
  openB = el('button', { class: 'btn primary', onclick: () => openSel() }, 'Edit photo');
  side = el('div', { class: 'lb-side' }); grid = el('div', { class: 'lb-scroll' });
  prevImg = el('img', { alt: '' }); prevCap = el('div', { class: 'lb-pcap' }); const stop = fn => e => { e.stopPropagation(); fn(); };
  prevL = el('button', { class: 'lb-nav l', title: 'Previous photo (←)', onclick: stop(() => go(-1)) }, '‹'); prevR = el('button', { class: 'lb-nav r', title: 'Next photo (→)', onclick: stop(() => go(1)) }, '›');
  prevBox = el('div', { class: 'lb-prev', hidden: true, onclick: () => S.cur < S.photos.length - 1 ? go(1) : hidePrev() }, prevImg, prevL, prevR,
    el('div', { class: 'lb-ptop' }, el('button', { class: 'btn primary', onclick: stop(() => openSel()) }, 'Edit this photo'), el('button', { class: 'btn', title: 'Back to the thumbnails (Esc)', onclick: stop(hidePrev) }, '✕ Close')), prevCap);
  root.style.setProperty('--lb', S.size + 'px');
  root.append(el('div', { class: 'dv-bar' }, title, count, el('span', { class: 'sp' }), sort, el('label', { class: 'sel lb-sizew' }, el('span', null, 'Size'), size), el('button', { class: 'btn', onclick: () => L.closeLibrary() }, '✕ Close')),
    el('div', { class: 'lb-body' }, side, el('div', { class: 'lb-main' }, grid, prevBox)),
    el('div', { class: 'lb-foot' }, status, el('button', { class: 'btn', onclick: () => S.cur >= 0 && (S.prev ? hidePrev() : showPrev()) }, 'Preview'), openB));
  const at = e => { const t = e.target.closest('.lb-tile'); return t ? +t.dataset.i : -1; };
  grid.addEventListener('click', e => { const i = at(e); if (i < 0) { if (e.target === grid || e.target.classList.contains('lb-grid')) { S.sel.clear(); S.cur = -1; paintSel(); } return; } select(i, e.metaKey || e.ctrlKey ? 'toggle' : e.shiftKey ? 'range' : ''); });
  grid.addEventListener('dblclick', e => { const i = at(e); if (i < 0) return; select(i, ''); openSel(); });
  grid.addEventListener('contextmenu', e => { const i = at(e); if (i < 0) return; if (!S.sel.has(i)) select(i, ''); const ph = S.photos[i];
    L.contextMenu(e, [{ label: S.sel.size > 1 ? `Edit ${S.sel.size} photos` : 'Edit photo' + (ph.also ? ' (RAW)' : ''), act: () => openSel() }, ph.also && { label: 'Edit the JPEG instead', act: () => openSel(true) }, { label: 'Big preview', act: showPrev }, N && '-', N && { label: 'Show in Finder', act: () => N.reveal(ph.main.p) }]); });
  if (!N) io = new IntersectionObserver(es => { for (const en of es) if (en.isIntersecting) { const t = en.target; io.unobserve(t); jobs.push(() => localThumb(t._ph.thumb).then(u => { t._img.src = u; }, () => t.classList.add('bad'))); } pump(); }, { root: grid, rootMargin: '500px' });
  window.addEventListener('keydown', onKey, true);
  drawSide();
  if (N) { N.onCards(onCards); N.folders().then(f => { S.folders = f; drawSide(); }); N.cards().then(onCards); }
};
})();
