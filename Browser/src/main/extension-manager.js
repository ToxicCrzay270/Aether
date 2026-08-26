'use strict';

const {
  EXTENSION_DEFINITIONS,
  publicCatalogState,
  validateExtensionDefinition
} = require('./extension-catalog');

const EXTENSION_ID_PATTERN = /^[a-p]{32}$/;
const BLOCKED_STARTUP_PATHS = Object.freeze({
  privacybadger: new Set(['/skin/firstRun.html'])
});

function safeFailureDetail(error) {
  const message = String(error?.message || '');
  if (/integrity|metadata|manifest|escapes|unavailable/i.test(message)) {
    return 'Bundled files failed verification.';
  }
  return 'The bundled extension could not be started.';
}

class ExtensionManager {
  constructor(options = {}) {
    if (!options.session) throw new TypeError('A persistent Electron session is required');
    if (!options.extensionRoot) throw new TypeError('A bundled extension root is required');

    this.session = options.session;
    this.extensionRoot = options.extensionRoot;
    this.onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : () => {};
    this.statuses = new Map(publicCatalogState('pending').map((entry) => [entry.key, entry]));
    this.loaded = new Map();
    this.loadingPromise = null;
    this.layer = null;
    this.layerError = null;

    try {
      const Layer = options.ExtensionsClass
        || require('electron-chrome-extensions').ElectronChromeExtensions;
      this.layer = new Layer({
        license: 'GPL-3.0',
        session: this.session,
        createTab: options.createTab,
        selectTab: options.selectTab,
        removeTab: options.removeTab,
        requestPermissions: () => false
      });
    } catch (error) {
      this.layerError = error;
    }
  }

  emitState() {
    try {
      this.onStateChange(this.getState());
    } catch {
      // Extension status reporting must never interrupt browser startup.
    }
  }

  updateStatus(key, status, detail = '') {
    const definition = EXTENSION_DEFINITIONS.find((entry) => entry.key === key);
    if (!definition) return;
    this.statuses.set(key, {
      key: definition.key,
      name: definition.name,
      version: definition.version,
      description: definition.description,
      status,
      detail
    });
    this.emitState();
  }

  async loadAll() {
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = this.loadAllOnce();
    return this.loadingPromise;
  }

  async loadAllOnce() {
    if (!this.layer) {
      for (const definition of EXTENSION_DEFINITIONS) {
        this.updateStatus(definition.key, 'error', 'The extension compatibility layer could not be started.');
      }
      return this.getState();
    }

    const extensionApi = this.session.extensions || this.session;
    if (typeof extensionApi.loadExtension !== 'function') {
      for (const definition of EXTENSION_DEFINITIONS) {
        this.updateStatus(definition.key, 'error', 'This Electron build cannot load browser extensions.');
      }
      return this.getState();
    }

    for (const definition of EXTENSION_DEFINITIONS) {
      this.updateStatus(definition.key, 'loading', 'Starting bundled extension…');
      try {
        const bundle = validateExtensionDefinition(this.extensionRoot, definition);
        const extension = await extensionApi.loadExtension(bundle.directory, { allowFileAccess: false });
        if (!extension || extension.version !== definition.version || !EXTENSION_ID_PATTERN.test(extension.id || '')) {
          throw new Error(`${definition.name} returned unexpected extension metadata`);
        }
        this.loaded.set(definition.key, { extension, bundle });
        this.updateStatus(definition.key, 'active', 'Installed automatically and active.');
      } catch (error) {
        this.loaded.delete(definition.key);
        this.updateStatus(definition.key, 'error', safeFailureDetail(error));
      }
    }
    return this.getState();
  }

  getState(privateMode = false) {
    if (privateMode) {
      return publicCatalogState('unavailable', 'Unavailable in private windows so the session remains in memory only.');
    }
    return EXTENSION_DEFINITIONS.map((definition) => ({ ...this.statuses.get(definition.key) }));
  }

  getAllowedOrigins() {
    return [...this.loaded.values()].map(({ extension }) => `chrome-extension://${extension.id}`);
  }

  isAllowedExtensionUrl(rawUrl) {
    let parsed;
    try {
      parsed = new URL(String(rawUrl));
    } catch {
      return false;
    }
    if (parsed.protocol !== 'chrome-extension:' || parsed.username || parsed.password || parsed.port) return false;
    return [...this.loaded.values()].some(({ extension }) => parsed.hostname === extension.id);
  }

  isBlockedStartupUrl(rawUrl) {
    let parsed;
    try {
      parsed = new URL(String(rawUrl));
    } catch {
      return false;
    }
    if (parsed.protocol !== 'chrome-extension:' || parsed.username || parsed.password || parsed.port) return false;
    for (const [key, { extension }] of this.loaded) {
      if (parsed.hostname === extension.id) {
        return BLOCKED_STARTUP_PATHS[key]?.has(parsed.pathname) || false;
      }
    }
    return false;
  }

  managementUrl(key) {
    const loaded = this.loaded.get(String(key || ''));
    if (!loaded) return null;
    const target = new URL(loaded.bundle.managementPath, `chrome-extension://${loaded.extension.id}/`).href;
    return this.isAllowedExtensionUrl(target) ? target : null;
  }

  addTab(contents, browserWindow) {
    if (!this.layer || !contents || contents.isDestroyed?.()) return;
    try {
      const currentLimit = Number(contents.getMaxListeners?.()) || 10;
      contents.setMaxListeners?.(Math.max(32, currentLimit));
      this.layer.addTab(contents, browserWindow);
      contents.once?.('destroyed', () => this.removeTab(contents));
    } catch {
      // A tab can disappear while a window is being torn down.
    }
  }

  selectTab(contents) {
    if (!this.layer || !contents || contents.isDestroyed?.()) return;
    try {
      this.layer.selectTab(contents);
    } catch {
      // Selection changes are best effort during renderer teardown.
    }
  }

  removeTab(contents) {
    if (!this.layer || !contents) return;
    try {
      this.layer.removeTab(contents);
    } catch {
      // Removal is idempotent in the compatibility layer.
    }
  }

  getContextMenuItems(contents, params) {
    if (!this.layer || !contents || contents.isDestroyed?.()) return [];
    try {
      return this.layer.getContextMenuItems(contents, params) || [];
    } catch {
      return [];
    }
  }
}

module.exports = { EXTENSION_ID_PATTERN, ExtensionManager, safeFailureDetail };
