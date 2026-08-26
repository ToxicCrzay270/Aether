'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { BaseWindow, Menu, WebContentsView, dialog, session, shell } = require('electron');
const { configurePrivacySession } = require('./privacy');
const { installAetherProtocol } = require('./protocol');
const { TabManager } = require('./tab-manager');

const SURFACE_NAMES = Object.freeze(['drag', 'nav', 'status', 'control', 'sidebar', 'popover', 'overlay']);
const OVERLAYS = new Set(['spotlight', 'palette', 'tabs']);
const POPOVERS = new Set(['privacy', 'downloads', 'audio', 'extensions', 'menu']);
const SIDE_PANELS = new Set(['Tabs', 'Bookmarks', 'History', 'Downloads', 'Notes', 'Reading']);
const SETTINGS_SECTIONS = new Set(['general', 'appearance', 'tabs', 'privacy', 'search', 'downloads', 'extensions', 'shortcuts', 'advanced', 'about']);
const LAYOUT = Object.freeze({
  chromeTop: 10,
  chromeSurfaceHeight: 68,
  contentGap: 6,
  navigationMinimumWidth: 470,
  navigationMaximumWidth: 650,
  controlCompactWidth: 400,
  controlWidth: 430,
  statusWidth: 310,
  islandSafetyGap: 18,
  sidebarWidth: 360,
  sidebarGap: 12,
  popoverWidth: 384
});

function limitedString(value, maximum = 4096) {
  return typeof value === 'string' ? value.slice(0, maximum) : '';
}

function commandPayload(message) {
  if (!message || typeof message !== 'object' || typeof message.name !== 'string') {
    throw new Error('Invalid command');
  }
  const payload = message.payload && typeof message.payload === 'object' && !Array.isArray(message.payload)
    ? message.payload
    : {};
  return { name: message.name, payload };
}

class AetherWindow {
  constructor(options) {
    this.controller = options.controller;
    this.stateStore = options.stateStore;
    this.privateMode = options.privateMode;
    this.profile = options.profile || null;
    this.partition = this.profile?.partition || `aether-private-${randomUUID()}`;
    this.uiPartition = `aether-chrome-${randomUUID()}`;
    this.browserSession = this.profile?.session || session.fromPartition(this.partition, { cache: true });
    this.chromeSession = session.fromPartition(this.uiPartition, { cache: false });
    if (!this.profile) installAetherProtocol(this.browserSession.protocol);
    installAetherProtocol(this.chromeSession.protocol);
    this.window = new BaseWindow({
      title: this.privateMode ? 'Aether — Private' : 'Aether',
      width: 1500,
      height: 960,
      minWidth: 920,
      minHeight: 640,
      show: false,
      frame: false,
      resizable: true,
      maximizable: true,
      minimizable: true,
      fullscreenable: true,
      backgroundColor: '#08110f'
    });

    this.surfacePreload = path.join(__dirname, '..', 'preload', 'surface.js');
    this.surfaces = new Map();
    this.attachedSurfaces = new Set();
    this.closedListeners = new Set();
    this.downloads = new Map();
    this.privacyStats = { blockedTotal: 0, trackers: 0, cookies: 0, parameters: 0 };
    this.overlay = null;
    this.popover = null;
    this.sidebar = false;
    this.sidePanel = 'Tabs';
    this.htmlFullscreen = false;
    this.destroyed = false;
    this.closing = false;
    this.cleanupPromise = null;
    this.broadcastQueued = false;

    this.tabManager = new TabManager({
      window: this.window,
      partition: this.partition,
      session: this.browserSession,
      getPreferences: () => this.stateStore.getPreferences(),
      onStateChange: () => this.queueBroadcast(),
      onBlocked: (webContentsId, category, amount) => this.recordBlocked(webContentsId, category, amount),
      onWebContentsCreated: (contents) => this.registerPageContents(contents),
      onExternalProtocol: (url) => this.requestExternalProtocol(url),
      isAllowedExtensionUrl: (url) => Boolean(this.profile?.isAllowedExtensionUrl(url)),
      onTabActivated: (contents) => this.profile?.selectTab(contents)
    });

    this.privacy = this.profile
      ? { clearData: () => this.profile.clearData(), destroy: async () => {} }
      : configurePrivacySession({
        session: this.browserSession,
        getPreferences: () => this.stateStore.getPreferences(),
        getTopLevelUrl: (webContentsId) => this.tabManager.getTopLevelUrl(webContentsId),
        onBlocked: (webContentsId, category, amount = 1) => this.recordBlocked(webContentsId, category, amount),
        onDownload: (download) => this.recordDownload(download),
        getParentWindow: () => this.window
      });

    this.window.on('resize', () => this.layout());
    this.window.on('maximize', () => this.queueBroadcast());
    this.window.on('unmaximize', () => this.queueBroadcast());
    this.window.on('enter-full-screen', () => this.queueBroadcast());
    this.window.on('leave-full-screen', () => this.queueBroadcast());
    this.window.on('close', (event) => {
      if (this.closing) return;
      event.preventDefault();
      this.destroy().catch((error) => console.error('Aether window cleanup failed:', error));
    });
    this.window.on('closed', () => this.handleClosed());
  }

  async initialise(options = {}) {
    await this.tabManager.initialise();
    await Promise.all(SURFACE_NAMES.map((name) => this.createSurface(name)));
    for (const name of ['drag', 'nav', 'status', 'control']) this.setSurfaceAttached(name, true);
    const isSmokeTest = process.env.AETHER_SMOKE_TEST === '1';
    this.layout();
    if (!isSmokeTest) {
      this.window.maximize();
      this.layout();
    }
    this.broadcastState();
    if (!isSmokeTest && options.show !== false) this.window.show();
  }

  async createSurface(name) {
    const view = new WebContentsView({
      webPreferences: {
        partition: this.uiPartition,
        preload: this.surfacePreload,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        spellcheck: false,
        devTools: true
      }
    });
    view.setBackgroundColor('#00000000');
    const contents = view.webContents;
    this.controller.registerUiContents(this, contents);
    this.attachInputHandlers(contents, false);
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => {
      if (!url.startsWith('aether://ui/')) event.preventDefault();
    });
    this.surfaces.set(name, view);
    await contents.loadURL(`aether://ui/surface.html?surface=${encodeURIComponent(name)}`);
  }

  registerPageContents(contents) {
    this.controller.registerPageContents(this, contents);
    this.profile?.addTab(contents, this.window);
    this.attachInputHandlers(contents, true);
    contents.on('enter-html-full-screen', () => {
      this.htmlFullscreen = true;
      this.layout();
    });
    contents.on('leave-html-full-screen', () => {
      this.htmlFullscreen = false;
      this.layout();
    });
    contents.on('context-menu', (_event, params) => this.showContextMenu(contents, params));
  }

  attachInputHandlers(contents, isPage) {
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.isAutoRepeat) return;
      const key = String(input.key || '').toLowerCase();
      const commandKey = input.control || input.meta;
      let handled = true;

      if (commandKey && input.shift && key === 'p') this.openOverlay('palette');
      else if (commandKey && input.shift && key === 't') this.tabManager.reopenClosedTab().catch(console.error);
      else if (commandKey && input.shift && key === 'n') this.controller.createWindow({ privateMode: true }).catch(console.error);
      else if (commandKey && input.shift && key === 'delete') this.openSettings();
      else if (commandKey && key === 'l') this.focusAddressEntry();
      else if (commandKey && key === 't') this.tabManager.createTab().catch(console.error);
      else if (commandKey && key === 'w') this.tabManager.closeTab().catch(console.error);
      else if (commandKey && key === 'b') this.toggleSidebar();
      else if (commandKey && key === 'j') this.openPopover('downloads');
      else if (commandKey && key === 'r') this.tabManager.reload();
      else if (commandKey && key === ',') this.openSettings();
      else if (commandKey && key === 'tab') this.openOverlay('tabs');
      else if (commandKey && /^[1-9]$/.test(key)) {
        const workspace = this.tabManager.workspaces[Number(key) - 1];
        if (workspace) this.tabManager.switchWorkspace(workspace.id);
      } else if (input.alt && key === 'left') this.tabManager.back();
      else if (input.alt && key === 'right') this.tabManager.forward();
      else if (key === 'f11') this.window.setFullScreen(!this.window.isFullScreen());
      else if (key === 'f12') this.tabManager.openDevTools();
      else if (key === 'escape' && (this.overlay || this.popover)) this.dismissTransientUi();
      else handled = false;

      if (handled) {
        event.preventDefault();
        this.queueBroadcast();
      } else if (isPage && key === 'browserback') {
        event.preventDefault();
        this.tabManager.back();
      } else if (isPage && key === 'browserforward') {
        event.preventDefault();
        this.tabManager.forward();
      }
    });
  }

  showContextMenu(contents, params) {
    const template = [];
    if (params.linkURL) {
      template.push({
        label: 'Open link in new tab',
        click: () => this.tabManager.createTab(params.linkURL).catch(console.error)
      });
      template.push({ label: 'Copy link address', role: 'copyLink' });
      template.push({ type: 'separator' });
    }
    if (params.isEditable) {
      template.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' });
      template.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' });
    } else if (params.selectionText) {
      template.push({ role: 'copy' }, { role: 'selectAll' });
    } else {
      template.push(
        { label: 'Back', enabled: this.tabManager.activeTab?.canGoBack, click: () => this.tabManager.back() },
        { label: 'Forward', enabled: this.tabManager.activeTab?.canGoForward, click: () => this.tabManager.forward() },
        { label: 'Reload', click: () => this.tabManager.reload() }
      );
    }
    const extensionItems = this.profile?.getContextMenuItems(contents, params) || [];
    if (extensionItems.length) template.push({ type: 'separator' }, ...extensionItems);
    template.push({ type: 'separator' }, { label: 'Inspect', click: () => contents.inspectElement(params.x, params.y) });
    Menu.buildFromTemplate(template).popup({ window: this.window });
  }

  getWindowSize() {
    const bounds = this.window.getContentBounds?.() || this.window.getBounds();
    return { width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) };
  }

  setSurfaceAttached(name, shouldAttach) {
    const view = this.surfaces.get(name);
    if (!view) return;
    const isAttached = this.attachedSurfaces.has(name);
    if (shouldAttach && !isAttached) {
      this.window.contentView.addChildView(view, name === 'drag' ? 0 : undefined);
      this.attachedSurfaces.add(name);
    } else if (!shouldAttach && isAttached) {
      this.window.contentView.removeChildView(view);
      this.attachedSurfaces.delete(name);
    } else if (shouldAttach && isAttached && ['overlay', 'popover'].includes(name)) {
      this.window.contentView.addChildView(view);
    }
  }

  layout() {
    if (this.destroyed) return;
    const { width, height } = this.getWindowSize();
    const showChrome = !this.htmlFullscreen;
    const frameWidth = width;
    const frameX = 0;
    const frameRight = width;
    const contentY = showChrome
      ? LAYOUT.chromeTop + LAYOUT.chromeSurfaceHeight + LAYOUT.contentGap
      : 0;
    const contentHeight = Math.max(1, height - contentY);

    const sidebarWidth = Math.min(LAYOUT.sidebarWidth, Math.max(0, frameWidth - 1));
    const sidebarOffset = showChrome && this.sidebar
      ? Math.min(frameWidth - 1, sidebarWidth + LAYOUT.sidebarGap)
      : 0;
    this.tabManager.setBounds({
      x: frameX + sidebarOffset,
      y: contentY,
      width: Math.max(1, frameWidth - sidebarOffset),
      height: contentHeight
    });

    const controlWidth = frameWidth < 1100 ? LAYOUT.controlCompactWidth : LAYOUT.controlWidth;
    const statusX = Math.round((width - LAYOUT.statusWidth) / 2);
    const leftOfStatus = statusX - LAYOUT.islandSafetyGap - frameX;
    const rightOfStatus = frameRight - (statusX + LAYOUT.statusWidth) - LAYOUT.islandSafetyGap;
    const showStatus = showChrome
      && leftOfStatus >= LAYOUT.navigationMinimumWidth
      && rightOfStatus >= controlWidth;
    const navigationCapacity = showStatus
      ? leftOfStatus
      : frameWidth - controlWidth - LAYOUT.islandSafetyGap;
    const navWidth = Math.max(
      LAYOUT.navigationMinimumWidth,
      Math.min(LAYOUT.navigationMaximumWidth, navigationCapacity)
    );

    this.setSurfaceAttached('drag', showChrome);
    this.setSurfaceAttached('nav', showChrome);
    this.setSurfaceAttached('control', showChrome);
    this.setSurfaceAttached('status', showStatus);
    this.setSurfaceAttached('sidebar', showChrome && this.sidebar);
    this.setSurfaceAttached('popover', showChrome && Boolean(this.popover));
    this.setSurfaceAttached('overlay', showChrome && Boolean(this.overlay));

    this.surfaces.get('drag')?.setBounds({
      x: frameX,
      y: 0,
      width: frameWidth,
      height: contentY
    });
    this.surfaces.get('nav')?.setBounds({
      x: frameX,
      y: LAYOUT.chromeTop,
      width: navWidth,
      height: LAYOUT.chromeSurfaceHeight
    });
    this.surfaces.get('control')?.setBounds({
      x: Math.max(frameX, frameRight - controlWidth),
      y: LAYOUT.chromeTop,
      width: controlWidth,
      height: LAYOUT.chromeSurfaceHeight
    });
    this.surfaces.get('status')?.setBounds({
      x: statusX,
      y: LAYOUT.chromeTop,
      width: LAYOUT.statusWidth,
      height: LAYOUT.chromeSurfaceHeight
    });
    this.surfaces.get('sidebar')?.setBounds({
      x: frameX,
      y: contentY,
      width: sidebarWidth,
      height: contentHeight
    });
    this.surfaces.get('popover')?.setBounds({
      x: Math.max(frameX, frameRight - LAYOUT.popoverWidth),
      y: LAYOUT.chromeTop + LAYOUT.chromeSurfaceHeight,
      width: Math.min(LAYOUT.popoverWidth, frameWidth),
      height: Math.min(560, Math.max(320, height - contentY))
    });
    this.surfaces.get('overlay')?.setBounds({ x: 0, y: 0, width, height });
    this.queueBroadcast();
  }

  getState() {
    const tabState = this.tabManager.serialise();
    return {
      ...tabState,
      preferences: this.stateStore.getPreferences(),
      privacy: { ...this.privacyStats },
      downloads: [...this.downloads.values()].slice(0, 25),
      overlay: this.overlay,
      popover: this.popover,
      sidebar: this.sidebar,
      sidePanel: this.sidePanel,
      extensions: this.controller.normalProfile.getExtensionState(this.privateMode),
      fullscreen: this.window.isFullScreen(),
      maximized: this.window.isMaximized(),
      privateMode: this.privateMode
    };
  }

  queueBroadcast() {
    if (this.broadcastQueued || this.destroyed) return;
    this.broadcastQueued = true;
    setImmediate(() => {
      this.broadcastQueued = false;
      this.broadcastState();
    });
  }

  broadcastState() {
    if (this.destroyed) return;
    const state = this.getState();
    for (const view of this.surfaces.values()) {
      const contents = view.webContents;
      if (!contents.isDestroyed()) contents.send('aether:state', state);
    }
  }

  recordBlocked(webContentsId, category, amount = 1) {
    if (!['trackers', 'cookies', 'parameters'].includes(category)) return;
    const safeAmount = Math.max(1, Math.min(1000, Number(amount) || 1));
    this.privacyStats[category] += safeAmount;
    this.privacyStats.blockedTotal += safeAmount;
    this.tabManager.markBlocked(webContentsId, category, safeAmount);
    this.queueBroadcast();
  }

  recordDownload(download) {
    if (!download || typeof download.id !== 'string') return;
    this.downloads.set(download.id, {
      id: download.id,
      filename: limitedString(download.filename, 260),
      percent: Math.max(0, Math.min(100, Number(download.percent) || 0)),
      state: limitedString(download.state, 32),
      receivedBytes: Number(download.receivedBytes) || 0,
      totalBytes: Number(download.totalBytes) || 0,
      savePath: limitedString(download.savePath, 1024)
    });
    this.queueBroadcast();
  }

  focusSurface(name) {
    setImmediate(() => {
      const view = this.surfaces.get(name);
      if (!this.destroyed && this.attachedSurfaces.has(name) && view && !view.webContents.isDestroyed()) {
        view.webContents.focus();
      }
    });
  }

  focusActivePage() {
    setImmediate(() => {
      const contents = this.tabManager.activeTab?.view.webContents;
      if (!this.destroyed && contents && !contents.isDestroyed()) contents.focus();
    });
  }

  openOverlay(type) {
    if (!OVERLAYS.has(type)) return;
    this.overlay = type;
    this.popover = null;
    if (type === 'tabs' && !this.privateMode) this.tabManager.capturePreviews().catch(() => {});
    this.layout();
    this.focusSurface('overlay');
  }

  openPopover(type) {
    if (!POPOVERS.has(type)) return;
    const closing = this.popover === type;
    this.popover = closing ? null : type;
    this.overlay = null;
    this.layout();
    if (closing) this.focusSurface('control');
    else this.focusSurface('popover');
  }

  toggleSidebar() {
    this.sidebar = !this.sidebar;
    this.layout();
    if (this.sidebar) this.focusSurface('sidebar');
    else this.focusSurface('nav');
  }

  dismissTransientUi() {
    const hadPopover = Boolean(this.popover);
    this.overlay = null;
    this.popover = null;
    this.layout();
    if (hadPopover) this.focusSurface('control');
    else this.focusActivePage();
  }

  focusAddressEntry() {
    const contents = this.tabManager.activeTab?.view.webContents;
    const currentUrl = contents && !contents.isDestroyed() ? contents.getURL() : '';
    if (!currentUrl.startsWith('aether://newtab/')) {
      this.openOverlay('spotlight');
      return;
    }

    this.overlay = null;
    this.popover = null;
    this.layout();
    setImmediate(() => {
      if (this.destroyed || contents.isDestroyed()) return;
      contents.focus();
      contents.send('aether:page:focus-address');
    });
  }

  openSettings(section) {
    const safeSection = SETTINGS_SECTIONS.has(section) ? section : '';
    const target = safeSection
      ? `aether://settings/?section=${encodeURIComponent(safeSection)}`
      : 'aether://settings/';
    this.tabManager.createTab(target, { activate: true }).catch(console.error);
    this.dismissTransientUi();
  }

  async handleCommand(message) {
    const { name, payload } = commandPayload(message);

    switch (name) {
      case 'back': this.tabManager.back(); break;
      case 'forward': this.tabManager.forward(); break;
      case 'reload': this.tabManager.reload(); break;
      case 'open-overlay': {
        const type = limitedString(payload.type, 32);
        if (OVERLAYS.has(type)) this.openOverlay(type);
        else this.dismissTransientUi();
        break;
      }
      case 'close-overlay': this.dismissTransientUi(); break;
      case 'toggle-sidebar': this.toggleSidebar(); break;
      case 'cycle-workspace': this.tabManager.cycleWorkspace(); break;
      case 'switch-workspace': this.tabManager.switchWorkspace(limitedString(payload.workspaceId, 64)); break;
      case 'new-tab':
        await this.tabManager.createTab(limitedString(payload.input) || 'aether://newtab/');
        this.dismissTransientUi();
        break;
      case 'select-tab':
        this.tabManager.activateTab(limitedString(payload.tabId, 80), limitedString(payload.workspaceId, 64) || undefined);
        this.dismissTransientUi();
        break;
      case 'close-tab': await this.tabManager.closeTab(limitedString(payload.tabId, 80) || undefined); break;
      case 'reopen-tab': await this.tabManager.reopenClosedTab(); break;
      case 'navigate':
        this.tabManager.navigate(limitedString(payload.input));
        this.dismissTransientUi();
        break;
      case 'focus-address': this.focusAddressEntry(); break;
      case 'open-popover': {
        const type = limitedString(payload.type, 32);
        if (POPOVERS.has(type)) this.openPopover(type);
        else this.dismissTransientUi();
        break;
      }
      case 'close-popover': this.dismissTransientUi(); break;
      case 'set-side-panel':
        if (SIDE_PANELS.has(payload.panel)) this.sidePanel = payload.panel;
        this.queueBroadcast();
        break;
      case 'toggle-mute': this.tabManager.toggleMute(limitedString(payload.tabId, 80) || undefined); break;
      case 'update-preference':
        if (typeof payload.path !== 'string') throw new Error('Invalid preference path');
        this.controller.updatePreference(payload.path, payload.value);
        break;
      case 'clear-data': await this.confirmAndClearData(); break;
      case 'open-extension': await this.openExtension(limitedString(payload.key, 64)); break;
      case 'open-settings': this.openSettings(limitedString(payload.section, 32)); break;
      case 'run-command': await this.runPaletteCommand(limitedString(payload.id, 80)); break;
      case 'window-action': await this.windowAction(limitedString(payload.action, 32)); break;
      default: throw new Error(`Unsupported command: ${name}`);
    }

    this.queueBroadcast();
    return this.getState();
  }

  async runPaletteCommand(id) {
    const actions = {
      'new-tab': () => this.tabManager.createTab(),
      'close-tab': () => this.tabManager.closeTab(),
      'reopen-tab': () => this.tabManager.reopenClosedTab(),
      'reopen-closed-tab': () => this.tabManager.reopenClosedTab(),
      'search-tabs': () => this.openOverlay('tabs'),
      'toggle-sidebar': () => this.toggleSidebar(),
      'toggle-tab-mute': () => this.tabManager.toggleMute(),
      'toggle-auto-hide': () => {
        const enabled = this.stateStore.getPreferences().autoHide;
        this.controller.updatePreference('autoHide', !enabled);
      },
      'open-settings': () => this.openSettings(),
      'open-downloads': () => this.openPopover('downloads'),
      'developer-tools': () => this.tabManager.openDevTools(),
      'clear-history': () => this.confirmAndClearData(),
      'new-window': () => this.controller.createWindow(),
      'new-private-window': () => this.controller.createWindow({ privateMode: true }),
      'switch-theme': () => {
        const current = this.stateStore.getPreferences().theme;
        this.controller.updatePreference('theme', current === 'light' ? 'dark' : 'light');
      },
      'exit': () => this.window.close()
    };
    const action = actions[id];
    if (action) await action();
    else if (id.startsWith('workspace-')) this.tabManager.switchWorkspace(id.replace('workspace-', ''));
    else if (id.startsWith('switch-workspace:')) this.tabManager.switchWorkspace(id.slice('switch-workspace:'.length));
    this.overlay = null;
    this.popover = null;
    this.layout();
  }

  async windowAction(action) {
    if (action === 'minimize') this.window.minimize();
    else if (action === 'maximize') this.window.isMaximized() ? this.window.unmaximize() : this.window.maximize();
    else if (action === 'restore') this.window.isFullScreen() ? this.window.setFullScreen(false) : this.window.unmaximize();
    else if (action === 'close') this.window.close();
    else if (action === 'fullscreen' || action === 'toggle-fullscreen') this.window.setFullScreen(!this.window.isFullScreen());
    else if (action === 'new-window') await this.controller.createWindow();
    else if (action === 'new-private-window') await this.controller.createWindow({ privateMode: true });
  }

  async confirmAndClearData() {
    const result = await dialog.showMessageBox(this.window, {
      type: 'warning',
      title: 'Clear browsing data',
      message: 'Clear cookies, cache, permissions and website storage?',
      detail: 'Downloads, Aether preferences and built-in extension settings will be kept.',
      buttons: ['Clear data', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    });
    if (result.response === 0) await this.clearBrowsingData();
  }

  async clearBrowsingData() {
    if (this.profile) await this.controller.clearNormalProfileData();
    else {
      await this.privacy.clearData();
      this.browsingDataDidClear();
    }
  }

  browsingDataDidClear() {
    this.tabManager.clearClosedTabs();
    this.privacyStats = { blockedTotal: 0, trackers: 0, cookies: 0, parameters: 0 };
    this.queueBroadcast();
  }

  async openExtension(key) {
    if (!this.profile || this.privateMode) throw new Error('Extensions are unavailable in private windows');
    await this.profile.openManagementPage(key, this);
    this.dismissTransientUi();
  }

  async requestExternalProtocol(rawUrl) {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return;
    }
    if (!['mailto:', 'tel:'].includes(parsed.protocol) || rawUrl.length > 4096) return;
    const result = await dialog.showMessageBox(this.window, {
      type: 'question',
      title: 'Open another application?',
      message: `Allow this ${parsed.protocol.slice(0, -1)} link to leave Aether?`,
      detail: rawUrl.slice(0, 500),
      buttons: ['Open', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    });
    if (result.response === 0) await shell.openExternal(rawUrl, { activate: true });
  }

  preferencesDidChange() {
    this.layout();
    this.queueBroadcast();
  }

  focus() {
    if (this.destroyed) return;
    if (this.window.isMinimized()) this.window.restore();
    this.window.show();
    this.window.focus();
  }

  show() {
    if (this.destroyed || this.window.isDestroyed()) return;
    this.window.show();
  }

  onceClosed(listener) {
    this.closedListeners.add(listener);
  }

  handleClosed() {
    if (!this.destroyed) {
      this.closing = true;
      this.privacy.destroy().catch(() => {});
      this.cleanupViews(false);
    }
    for (const listener of this.closedListeners) listener();
    this.closedListeners.clear();
  }

  cleanupViews(detachFromWindow = true) {
    if (this.destroyed) return;
    this.destroyed = true;
    this.tabManager.destroy(detachFromWindow);
    for (const [name, view] of this.surfaces) {
      if (detachFromWindow && this.attachedSurfaces.has(name) && !this.window.isDestroyed()) {
        this.window.contentView.removeChildView(view);
      }
      if (!view.webContents.isDestroyed()) view.webContents.close();
    }
    this.surfaces.clear();
    this.attachedSurfaces.clear();
  }

  async destroy() {
    if (this.cleanupPromise) return this.cleanupPromise;
    this.closing = true;
    this.cleanupPromise = (async () => {
      await this.privacy.destroy();
      this.cleanupViews(true);
      if (!this.window.isDestroyed()) this.window.destroy();
    })();
    return this.cleanupPromise;
  }
}

module.exports = { AetherWindow };
