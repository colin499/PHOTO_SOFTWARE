// Bridge between the editor page and the Mac app: native save dialogs and files opened from Finder.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('solNative', {
  // o = { name, desc, exts, data (ArrayBuffer), path? } -> saved path, or null when cancelled
  save: o => ipcRenderer.invoke('sol:save', o),
  pathOf: file => { try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; } },
  onOpen: cb => ipcRenderer.on('sol:open', (e, f) => cb(f)),
  ready: () => ipcRenderer.send('sol:ready'),
});
window.addEventListener('DOMContentLoaded', () => document.body.classList.add('electron'));
