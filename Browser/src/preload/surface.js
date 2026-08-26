'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aetherUI', Object.freeze({
  getState: () => ipcRenderer.invoke('aether:ui:get-state'),
  command: (name, payload = {}) => ipcRenderer.invoke('aether:ui:command', { name, payload }),
  onState: (listener) => {
    if (typeof listener !== 'function') return () => {};
    const wrapped = (_event, state) => listener(state);
    ipcRenderer.on('aether:state', wrapped);
    return () => ipcRenderer.removeListener('aether:state', wrapped);
  }
}));
