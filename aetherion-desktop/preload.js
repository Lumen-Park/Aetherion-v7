const { contextBridge, ipcRenderer } = require('electron');

// Only our own "can't connect" page gets this, not the pages from the server.
if (window.location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('aetherion', {
    getServer: () => ipcRenderer.invoke('server:get'),
    connect: (address) => ipcRenderer.invoke('server:connect', address),
  });
}
