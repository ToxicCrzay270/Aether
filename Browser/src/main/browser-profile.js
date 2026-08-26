'use strict';

const path = require('node:path');
const { app, session } = require('electron');
const { ExtensionManager } = require('./extension-manager');
const { configurePrivacySession, getPrivacyPreferences } = require('./privacy');
const { installAetherProtocol } = require('./protocol');

const NORMAL_PARTITION = 'persist:aether-browser';

function bundledExtensionRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'extensions')
    : path.join(app.getAppPath(), 'resources', 'extensions');
}

class BrowserProfile {
  constructor(options = {}) {
    this.controller = options.controller;
    this.stateStore = options.stateStore;
    this.partition = NORMAL_PARTITION;
    this.session = session.fromPartition(this.partition, { cache: true });
    installAetherProtocol(this.session.protocol);
    this.initialisePromise = null;
    this.destroyPromise = null;

    this.extensions = new ExtensionManager({
      session: this.session,
      extensionRoot: options.extensionRoot || bundledExtensionRoot(),
      ExtensionsClass: options.ExtensionsClass,
      onStateChange: () => this.controller.broadcastExtensionState(),
      createTab: (details) => this.controller.handleExtensionCreateTab(details),
      selectTab: (contents) => this.controller.selectPageContents(contents),
      removeTab: (contents) => this.controller.closePageContents(contents)
    });

    this.privacy = configurePrivacySession({
      session: this.session,
      networkProtection: false,
      getPreferences: () => this.stateStore.getPreferences(),
      getTopLevelUrl: (webContentsId) => this.controller.topLevelUrlForContents(webContentsId),
      onBlocked: (webContentsId, category, amount = 1) => {
        this.controller.pageOwners.get(webContentsId)?.recordBlocked(webContentsId, category, amount);
      },
      onDownload: (download, _item, contents) => this.controller.recordProfileDownload(download, contents),
      getParentWindow: (contents) => this.controller.pageOwners.get(contents?.id)?.window || null,
      getExcludedOrigins: () => this.extensions.getAllowedOrigins()
    });
  }

  async initialise() {
    if (this.initialisePromise) return this.initialisePromise;
    this.initialisePromise = (async () => {
      await this.extensions.loadAll();
      if (getPrivacyPreferences(this.stateStore.getPreferences()).clearOnExit) {
        await this.privacy.clearData();
      }
      this.controller.broadcastExtensionState();
      return this;
    })();
    return this.initialisePromise;
  }

  getExtensionState(privateMode = false) {
    return this.extensions.getState(privateMode);
  }

  addTab(contents, browserWindow) {
    this.extensions.addTab(contents, browserWindow);
  }

  selectTab(contents) {
    this.extensions.selectTab(contents);
  }

  getContextMenuItems(contents, params) {
    return this.extensions.getContextMenuItems(contents, params);
  }

  isAllowedExtensionUrl(url) {
    return this.extensions.isAllowedExtensionUrl(url);
  }

  isBlockedExtensionStartupUrl(url) {
    return this.extensions.isBlockedStartupUrl(url);
  }

  async openManagementPage(key, owner) {
    const target = this.extensions.managementUrl(key);
    if (!target || !owner || owner.privateMode) throw new Error('That extension is not available in this window');
    await owner.tabManager.createTrustedExtensionTab(target);
  }

  clearData() {
    return this.privacy.clearData();
  }

  destroy() {
    if (this.destroyPromise) return this.destroyPromise;
    this.destroyPromise = this.privacy.destroy();
    return this.destroyPromise;
  }
}

module.exports = { BrowserProfile, NORMAL_PARTITION, bundledExtensionRoot };
