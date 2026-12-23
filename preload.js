const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('estante', {
  env: () => ipcRenderer.invoke('env'),
  books: () => ipcRenderer.invoke('books'),
  add: (files) => ipcRenderer.invoke('add', files),
  convert: (id, fmt) => ipcRenderer.invoke('convert', id, fmt),
  sendUsb: (id) => ipcRenderer.invoke('sendUsb', id),
  sendWeb: (id) => ipcRenderer.invoke('sendWeb', id),
  exportFile: (id, fmt) => ipcRenderer.invoke('export', id, fmt),
  read: (id) => ipcRenderer.invoke('read', id),
  openFolder: (id) => ipcRenderer.invoke('openFolder', id),
  pickLibrary: () => ipcRenderer.invoke('pickLibrary'),
  links: () => ipcRenderer.invoke('links'),
  saveLinks: (list) => ipcRenderer.invoke('saveLinks', list),
  openLink: (url) => ipcRenderer.invoke('openLink', url),
  pathFor: (file) => webUtils.getPathForFile(file),
  onJob: (cb) => ipcRenderer.on('job', (_e, d) => cb(d)),
  onKindle: (cb) => ipcRenderer.on('kindle', (_e, d) => cb(d))
});
