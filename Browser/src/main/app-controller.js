'use strict';

const { ipcMain } = require('electron');
const { AetherWindow } = require('./aether-window');
const { BrowserProfile } = require('./browser-profile');

const UI_SURFACES = new Set(['drag', 'nav', 'status', 'control', 'sidebar', 'popover', 'overlay']);
const SETTINGS_SECTIONS = new Set(['general', 'appearance', 'tabs', 'privacy', 'search', 'downloads', 'extensions', 'shortcuts', 'advanced', 'about']);

function parseMainFrameUrl(event) {
  if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('IPC is only available to the registered main frame');
  }
  try {
    return new URL(event.senderFrame.url);
  } catch {
    throw new Error('Invalid IPC sender URL');
  }
}

class AppController {
  constructor(stateStore) {
    this.stateStore = stateStore;
    this.windows = new Set();
    this.uiOwners = new Map();
    this.pageOwners = new Map();
    this.registerIpcHandlers();
    this.normalProfile = new BrowserProfile({ controller: this, stateStore: this.stateStore });
  }

  async createWindow(options = {}) {
    const privateMode = Boolean(options.privateMode);
    const browserWindow = new AetherWindow({
      controller: this,
      stateStore: this.stateStore,
      privateMode,
      profile: privateMode ? null : this.normalProfile
    });
    this.windows.add(browserWindow);
    browserWindow.onceClosed(() => this.windows.delete(browserWindow));
    await browserWindow.initialise({ show: privateMode });
    if (!privateMode) {
      await this.normalProfile.initialise();
      browserWindow.queueBroadcast();
      browserWindow.show();
    }
    return browserWindow;
  }

  registerUiContents(owner, contents) {
    this.uiOwners.set(contents.id, owner);
    contents.once('destroyed', () => this.uiOwners.delete(contents.id));
  }

  registerPageContents(owner, contents) {
    this.pageOwners.set(contents.id, owner);
    contents.once('destroyed', () => this.pageOwners.delete(contents.id));
  }

  focusedNormalWindow() {
    const normalWindows = [...this.windows].filter((owner) => !owner.privateMode && !owner.destroyed);
    return normalWindows.find((owner) => owner.window.isFocused?.()) || normalWindows[0] || null;
  }

  async handleExtensionCreateTab(details = {}) {
    const owner = this.focusedNormalWindow();
    const currentContents = owner?.tabManager.activeTab?.view.webContents;
    if (!owner || !currentContents || currentContents.isDestroyed()) {
      throw new Error('No normal browser tab is available');
    }

    const requestedUrl = typeof details.url === 'string' ? details.url.slice(0, 4096) : '';
    if (requestedUrl && this.normalProfile.isAllowedExtensionUrl(requestedUrl)
      && !this.normalProfile.isBlockedExtensionStartupUrl(requestedUrl)) {
      const tab = await owner.tabManager.createTrustedExtensionTab(requestedUrl, {
        activate: details.active !== false
      });
      return [tab.view.webContents, owner.window];
    }

    // Startup/welcome pages from bundled extensions are intentionally suppressed.
    return [currentContents, owner.window];
  }

  selectPageContents(contents) {
    return this.pageOwners.get(contents?.id)?.tabManager.activateByContents(contents) || false;
  }

  closePageContents(contents) {
    return this.pageOwners.get(contents?.id)?.tabManager.closeByContents(contents) || false;
  }

  topLevelUrlForContents(webContentsId) {
    return this.pageOwners.get(webContentsId)?.tabManager.getTopLevelUrl(webContentsId) || '';
  }

  recordProfileDownload(download, contents) {
    const owner = this.pageOwners.get(contents?.id) || this.focusedNormalWindow();
    owner?.recordDownload(download);
  }

  broadcastExtensionState() {
    for (const owner of this.windows) owner.queueBroadcast();
  }

  async clearNormalProfileData() {
    await this.normalProfile.clearData();
    for (const owner of this.windows) {
      if (!owner.privateMode) owner.browsingDataDidClear();
    }
  }

  getUiOwner(event) {
    const owner = this.uiOwners.get(event.sender.id);
    const senderUrl = parseMainFrameUrl(event);
    const surface = senderUrl.searchParams.get('surface');
    if (!owner || senderUrl.protocol !== 'aether:' || senderUrl.hostname !== 'ui'
      || senderUrl.pathname !== '/surface.html' || !UI_SURFACES.has(surface)) {
      throw new Error('Unauthorised UI sender');
    }
    return owner;
  }

  getInternalPageOwner(event, settingsOnly = false) {
    const owner = this.pageOwners.get(event.sender.id);
    const senderUrl = parseMainFrameUrl(event);
    const allowedHost = settingsOnly ? senderUrl.hostname === 'settings' : ['newtab', 'settings'].includes(senderUrl.hostname);
    const sectionValues = senderUrl.searchParams.getAll('section');
    const allowedSearch = !senderUrl.search || (
      senderUrl.hostname === 'settings'
      && sectionValues.length === 1
      && [...senderUrl.searchParams.keys()].length === 1
      && SETTINGS_SECTIONS.has(sectionValues[0])
    );
    if (!owner || senderUrl.protocol !== 'aether:' || !allowedHost || senderUrl.pathname !== '/'
      || senderUrl.username || senderUrl.password || senderUrl.port || !allowedSearch || senderUrl.hash) {
      throw new Error('Unauthorised page sender');
    }
    return owner;
  }

  updatePreference(path, value) {
    const preferences = this.stateStore.updatePreference(path, value);
    for (const window of this.windows) window.preferencesDidChange(preferences);
    return preferences;
  }

  registerIpcHandlers() {
    ipcMain.handle('aether:ui:get-state', (event) => this.getUiOwner(event).getState());
    ipcMain.handle('aether:ui:command', (event, message) => {
      const owner = this.getUiOwner(event);
      return owner.handleCommand(message);
    });
    ipcMain.handle('aether:page:get-state', (event) => this.getInternalPageOwner(event).getState());
    ipcMain.handle('aether:page:update-preference', (event, message) => {
      this.getInternalPageOwner(event, true);
      if (!message || typeof message.path !== 'string') throw new Error('Invalid preference update');
      return this.updatePreference(message.path, message.value);
    });
    ipcMain.handle('aether:page:clear-data', async (event) => {
      const owner = this.getInternalPageOwner(event, true);
      await owner.clearBrowsingData();
      return owner.getState();
    });
    ipcMain.handle('aether:page:command', (event, message) => {
      const owner = this.getInternalPageOwner(event);
      return owner.handleCommand(message);
    });
  }

  async destroy() {
    await Promise.all([...this.windows].map((window) => window.destroy()));
    this.windows.clear();
    await this.normalProfile.destroy();
  }
}

module.exports = { AppController };
