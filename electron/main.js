// Sol — Mac app shell. Serves the editor from inside the app (no network), adds native save dialogs.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, shell } = require('electron');
const path = require('path'), fs = require('fs');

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
  loadState();
  protocol.handle('sol', async req => {
    try {
      const u = new URL(req.url); let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
      const f = path.normalize(path.join(ROOT, rel));
      if (!f.startsWith(ROOT + path.sep) || !ALLOWED.includes(path.relative(ROOT, f).split(path.sep)[0])) return new Response('Forbidden', { status: 403 });
      const data = await fs.promises.readFile(f);
      return new Response(data, { headers: { 'content-type': MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' } });
    } catch (e) { return new Response('Not found', { status: 404 }); }
  });
  buildMenu(); createWindow();
});
app.on('window-all-closed', () => app.quit());
