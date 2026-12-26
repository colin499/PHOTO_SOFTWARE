// Bridge between the editor page and the Mac app: native save dialogs and files opened from Finder.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('solNative', {
  // o = { name, desc, exts, data (ArrayBuffer), path? } -> saved path, or null when cancelled
  save: o => ipcRenderer.invoke('sol:save', o),
  pathOf: file => { try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; } },
  onOpen: cb => ipcRenderer.on('sol:open', (e, f) => cb(f)),
  ready: () => ipcRenderer.send('sol:ready'),
  // Library: connected camera cards, folders of photos. Paths outside those are refused by the app.
  lib: {
    cards: () => ipcRenderer.invoke('sol:lib:cards'),
    onCards: cb => ipcRenderer.on('sol:lib:cards', (e, c) => cb(c)),
    folders: () => ipcRenderer.invoke('sol:lib:folders'),
    pick: () => ipcRenderer.invoke('sol:lib:pick'),
    add: p => ipcRenderer.invoke('sol:lib:add', p),
    list: p => ipcRenderer.invoke('sol:lib:list', p),
    read: p => ipcRenderer.invoke('sol:lib:read', p),
    reveal: p => ipcRenderer.send('sol:lib:reveal', p),
  },
});
window.addEventListener('DOMContentLoaded', () => document.body.classList.add('electron'));
