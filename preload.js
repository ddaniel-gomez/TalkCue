const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('talkcue', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (partial) => ipcRenderer.invoke('save-config', partial),
  resizeWindow: (height) => ipcRenderer.send('resize-window', height),
  hideWindow: () => ipcRenderer.send('hide-window'),
  recenterWindow: () => ipcRenderer.send('recenter-window'),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  copyText: (text) => ipcRenderer.invoke('copy-text', text),
  onFocusInput: (cb) => ipcRenderer.on('focus-input', () => cb()),
  onOpenSettings: (cb) => ipcRenderer.on('open-settings', () => cb()),
  onConfigUpdated: (cb) => ipcRenderer.on('config-updated', (_e, cfg) => cb(cfg))
});
