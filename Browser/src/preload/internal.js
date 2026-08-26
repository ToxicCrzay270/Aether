'use strict';

const { contextBridge, ipcRenderer } = require('electron');

if (globalThis.location?.protocol === 'aether:') {
  const isSettings = globalThis.location.hostname === 'settings';
  const isNewTab = globalThis.location.hostname === 'newtab';
  const api = {
    getState: () => ipcRenderer.invoke('aether:page:get-state'),
    openUrl: (input) => ipcRenderer.invoke('aether:page:command', { name: 'navigate', payload: { input } }),
    newTab: (input) => ipcRenderer.invoke('aether:page:command', { name: 'new-tab', payload: { input } }),
    openSettings: (section) => ipcRenderer.invoke('aether:page:command', { name: 'open-settings', payload: { section } })
  };
  if (isNewTab) {
    api.onFocusAddress = (listener) => {
      if (typeof listener !== 'function') return () => {};
      const wrapped = () => listener();
      ipcRenderer.on('aether:page:focus-address', wrapped);
      return () => ipcRenderer.removeListener('aether:page:focus-address', wrapped);
    };
  }
  if (isSettings) {
    api.updatePreference = (path, value) => ipcRenderer.invoke('aether:page:update-preference', { path, value });
    api.clearData = () => ipcRenderer.invoke('aether:page:clear-data');
    api.openExtension = (key) => ipcRenderer.invoke('aether:page:command', {
      name: 'open-extension',
      payload: { key }
    });
  }
  contextBridge.exposeInMainWorld('aetherPage', Object.freeze(api));
}
