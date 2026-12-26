// Sol — Mac app shell. Serves the editor from inside the app (no network), adds native save dialogs.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, shell, nativeImage } = require('electron');
const path = require('path'), fs = require('fs'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const ALLOWED = ['index.html', 'css', 'js', 'vendor'];
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', wasm: 'application/wasm', woff2: 'font/woff2', json: 'application/json', png: 'image/png', svg: 'image/svg+xml' };
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";

protocol.registerSchemesAsPrivileged([{ scheme: 'sol', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

let win = null, rendererReady = false; const pending = [];
const stateFile = () => path.join(app.getPath('userData'), 'state.json');
let state = {}; const loadState = () => { try { state = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch (e) { state = {}; } };
const saveState = () => { try { fs.mkdirSync(path.dirname(stateFile()), { recursive: true }); fs.writeFileSync(stateFile(), JSON.stringify(state)); } catch (e) {} };
const lastDir = () => (state.dir && fs.existsSync(state.dir)) ? state.dir : app.getPath('pictures');

const sendFile = async p => { try { const data = await fs.promises.readFile(p); win.webContents.send('sol:open', { name: path.basename(p), path: p, data }); } catch (e) { dialog.showErrorBox('Sol', 'Could not read ' + p); } };
const openPath = p => { if (win && rendererReady) { if (win.isMinimized()) win.restore(); win.focus(); sendFile(p); } else pending.push(p); };
app.on('open-file', (e, p) => { e.preventDefault(); openPath(p); });

function createWindow() {
  rendererReady = false;
  win = new BrowserWindow({
    width: 1500, height: 950, minWidth: 980, minHeight: 620, backgroundColor: '#f6cfc6', title: 'Sol',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 13, y: 10 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.loadURL('sol://app/');
  const wc = win.webContents;
  wc.on('will-navigate', e => e.preventDefault());                 // the editor is a single page; never leave it
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.session.setPermissionRequestHandler((w, perm, cb) => cb(perm === 'fullscreen' || perm === 'local-fonts' || perm === 'clipboard-read' || perm === 'clipboard-sanitized-write'));
  wc.on('will-prevent-unload', e => {                              // the page reports unsaved work
    const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Cancel', 'Quit Without Saving'], defaultId: 0, cancelId: 0, message: 'You have unsaved changes.', detail: 'Photos that are not saved as a project or exported will be lost.' });
    if (r === 1) e.preventDefault();
  });
  win.on('closed', () => { win = null; });
}

ipcMain.on('sol:ready', () => { rendererReady = true; while (pending.length) sendFile(pending.shift()); });

/* ---------- Library: SD cards, folders of photos, thumbnails ---------- */
const PLAIN = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const PHOTO = new Set([...PLAIN, 'raf', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'dng', 'orf', 'ori', 'rw2', 'raw', 'rwl', 'pef', 'ptx', 'srw', 'x3f', '3fr', 'fff', 'iiq', 'erf', 'mef', 'mos', 'mrw', 'kdc', 'dcr', 'gpr', 'dcs', 'k25', 'rwz', 'bay', 'cap', 'eip']);
const extOf = p => path.extname(p).slice(1).toLowerCase();
const MAX_PHOTOS = 20000, MAX_DEPTH = 6;
// The page may only list, preview and open photos inside folders the user chose (or dropped) and connected camera cards.
const roots = new Set();
const inRoots = p => { if (typeof p !== 'string' || !path.isAbsolute(p)) return false; p = path.resolve(p); for (const r of roots) if (p === r || p.startsWith(r + path.sep)) return true; return false; };
const fromPage = e => win && e.sender === win.webContents;
const isDir = async p => { try { return (await fs.promises.stat(p)).isDirectory(); } catch (e) { return false; } };
const recentFolders = () => (Array.isArray(state.folders) ? state.folders : []).filter(p => typeof p === 'string' && fs.existsSync(p));
const addFolder = p => { p = path.resolve(p); roots.add(p); state.folders = [p, ...recentFolders().filter(x => x !== p)].slice(0, 8); saveState(); return { name: path.basename(p) || p, path: p }; };

// A camera card is any mounted volume with a DCIM folder. /Volumes is checked every couple of seconds.
let cards = [], scanning = false;
const scanCards = async () => {
  if (scanning) return; scanning = true;
  try {
    let ents = []; try { ents = await fs.promises.readdir('/Volumes', { withFileTypes: true }); } catch (e) { /* not a Mac */ }
    const found = [];
    for (const d of ents) { if (d.isSymbolicLink() || d.name.startsWith('.')) continue; const p = path.join('/Volumes', d.name); if (await isDir(path.join(p, 'DCIM'))) found.push({ name: d.name, path: p }); }
    if (JSON.stringify(found) !== JSON.stringify(cards)) {
      for (const c of cards) roots.delete(c.path); cards = found; for (const c of cards) roots.add(c.path);
      if (win && rendererReady) win.webContents.send('sol:lib:cards', cards);
    }
  } finally { scanning = false; }
};

const listPhotos = async root => {
  const out = [];
  const walk = async (dir, depth) => {
    let ents; try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (e) { return; }
    const files = [], dirs = [];
    for (const d of ents) { if (d.name.startsWith('.')) continue; if (d.isDirectory()) { if (depth < MAX_DEPTH && d.name !== 'node_modules' && !/\.(app|photoslibrary|lrdata|lrcat-data)$/i.test(d.name)) dirs.push(d.name); } else if (d.isFile() && PHOTO.has(extOf(d.name))) files.push(d.name); }
    await Promise.all(files.map(async n => { const p = path.join(dir, n); try { const st = await fs.promises.stat(p); if (st.size > 0 && out.length < MAX_PHOTOS) out.push({ p, s: st.size, t: st.mtimeMs }); } catch (e) { /* vanished */ } }));
    for (const n of dirs) if (out.length < MAX_PHOTOS) await walk(path.join(dir, n), depth + 1);
  };
  await walk(root, 0); return out;
};

ipcMain.handle('sol:lib:cards', e => fromPage(e) ? cards : []);
ipcMain.handle('sol:lib:folders', e => fromPage(e) ? recentFolders().map(p => ({ name: path.basename(p) || p, path: p })) : []);
ipcMain.handle('sol:lib:pick', async e => {
  if (!fromPage(e)) return null;
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder of photos', defaultPath: recentFolders()[0] || app.getPath('pictures'), properties: ['openDirectory'] });
  return r.canceled || !r.filePaths[0] ? null : addFolder(r.filePaths[0]);
});
ipcMain.handle('sol:lib:add', async (e, p) => fromPage(e) && typeof p === 'string' && path.isAbsolute(p) && await isDir(p) ? addFolder(p) : null);   // a folder dropped on the window
ipcMain.handle('sol:lib:list', async (e, p) => fromPage(e) && inRoots(p) && await isDir(p) ? listPhotos(path.resolve(p)) : null);
ipcMain.handle('sol:lib:read', async (e, p) => { if (!fromPage(e) || !inRoots(p) || !PHOTO.has(extOf(p))) return null; return { name: path.basename(p), path: p, data: await fs.promises.readFile(p) }; });
ipcMain.on('sol:lib:reveal', (e, p) => { if (fromPage(e) && inRoots(p)) shell.showItemInFolder(path.resolve(p)); });

// Thumbnails: macOS Quick Look first (handles RAW and rotation), else the picture itself / the JPEG preview inside a RAW file. Cached on disk.
const thumbDir = () => path.join(app.getPath('userData'), 'thumbs');
let running = 0; const waiting = [];
const slot = async fn => { if (running >= 4) await new Promise(r => waiting.push(r)); running++; try { return await fn(); } finally { running--; const n = waiting.shift(); if (n) n(); } };
const fit = (img, s) => { const z = img.getSize(), k = s / Math.max(z.width, z.height); return k < 1 ? img.resize({ width: Math.max(1, Math.round(z.width * k)), height: Math.max(1, Math.round(z.height * k)), quality: 'good' }) : img; };
const isIcon = img => { const z = img.getSize(); if (z.width !== z.height) return false; const b = img.toBitmap(); return b.length >= 4 && b[3] < 250; };   // Quick Look hands back a generic file icon for formats it cannot read
const ownThumb = async (p, s) => {
  if (PLAIN.has(extOf(p))) { const img = nativeImage.createFromPath(p); return img.isEmpty() ? null : fit(img, s); }
  const buf = await fs.promises.readFile(p), sig = Buffer.from([0xff, 0xd8, 0xff]); let o = -1, best = null, area = 0;
  for (let n = 0; n < 16 && (o = buf.indexOf(sig, o + 1)) >= 0; n++) { const img = nativeImage.createFromBuffer(buf.subarray(o)); if (img.isEmpty()) continue; const z = img.getSize(); if (z.width * z.height > area) { best = img; area = z.width * z.height; } if (Math.max(z.width, z.height) >= s) break; }
  return best && fit(best, s);
};
const thumbnail = async (p, s) => {
  const st = await fs.promises.stat(p), file = path.join(thumbDir(), crypto.createHash('sha1').update([p, st.size, st.mtimeMs, s].join('|')).digest('hex') + '.jpg');
  try { return await fs.promises.readFile(file); } catch (e) { /* not cached yet */ }
  return slot(async () => {
    let img = null;
    try { img = await nativeImage.createThumbnailFromPath(p, { width: s, height: s }); if (img.isEmpty() || isIcon(img)) img = null; } catch (e) { img = null; }
    if (!img) img = await ownThumb(p, s);
    if (!img) throw new Error('no preview');
    const data = fit(img, s).toJPEG(84);
    fs.promises.mkdir(thumbDir(), { recursive: true }).then(() => fs.promises.writeFile(file, data)).catch(() => {});
    return data;
  });
};
const pruneThumbs = async () => { try { const dir = thumbDir(), names = await fs.promises.readdir(dir); if (names.length < 30000) return; const st = await Promise.all(names.map(async n => ({ n, t: (await fs.promises.stat(path.join(dir, n))).mtimeMs }))); st.sort((a, b) => a.t - b.t); for (const x of st.slice(0, names.length - 15000)) fs.promises.unlink(path.join(dir, x.n)).catch(() => {}); } catch (e) { /* nothing cached */ } };
const serveThumb = async u => {
  const p = u.searchParams.get('p'), s = Math.min(2560, Math.max(64, parseInt(u.searchParams.get('s'), 10) || 480));
  if (!inRoots(p) || !PHOTO.has(extOf(p))) return new Response('Forbidden', { status: 403 });
  try { return new Response(await thumbnail(path.resolve(p), s), { headers: { 'content-type': 'image/jpeg', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=86400' } }); }
  catch (e) { return new Response('No preview', { status: 404 }); }
};
ipcMain.handle('sol:save', async (e, o) => {
  if (!win || e.sender !== win.webContents || !o || !o.data) return null;
  let p = null;
  // "Save" straight over a project that is already on disk; everything else asks where to put the file.
  if (typeof o.path === 'string' && path.isAbsolute(o.path) && /\.sol$/i.test(o.path) && fs.existsSync(o.path)) p = o.path;
  if (!p) {
    const exts = (o.exts || []).map(x => String(x).replace(/^\./, ''));
    const r = await dialog.showSaveDialog(win, { title: 'Save', defaultPath: path.join(lastDir(), path.basename(String(o.name || 'Untitled'))), filters: exts.length ? [{ name: String(o.desc || 'File'), extensions: exts }] : [], properties: ['createDirectory', 'showOverwriteConfirmation'] });
    if (r.canceled || !r.filePath) return null;
    p = r.filePath;
  }
  await fs.promises.writeFile(p, Buffer.from(o.data));
  state.dir = path.dirname(p); saveState();
  return p;
});

const buildMenu = () => Menu.setApplicationMenu(Menu.buildFromTemplate([
  { label: 'Sol', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
  // Only the clipboard roles live here (macOS needs them for ⌘X/⌘C/⌘V); every other command is in the editor's own menu bar.
  { label: 'Clipboard', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }] },
  { label: 'Window', submenu: [{ label: 'Minimize', click: () => win && win.minimize() }, { role: 'zoom' }, { role: 'togglefullscreen' }, { type: 'separator' }, { label: 'Show Saved Files Folder', click: () => shell.openPath(lastDir()) }] },
]));

app.whenReady().then(() => {
  loadState(); for (const p of recentFolders()) roots.add(p);
  protocol.handle('sol', async req => {
    try {
      const u = new URL(req.url); let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
      if (rel === '__thumb') return await serveThumb(u);
      const f = path.normalize(path.join(ROOT, rel));
      if (!f.startsWith(ROOT + path.sep) || !ALLOWED.includes(path.relative(ROOT, f).split(path.sep)[0])) return new Response('Forbidden', { status: 403 });
      const data = await fs.promises.readFile(f);
      return new Response(data, { headers: { 'content-type': MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' } });
    } catch (e) { return new Response('Not found', { status: 404 }); }
  });
  buildMenu(); createWindow();
  scanCards(); setInterval(scanCards, 2500); pruneThumbs();
});
app.on('window-all-closed', () => app.quit());
