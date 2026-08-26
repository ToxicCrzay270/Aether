'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { WebContentsView } = require('electron');
const { WORKSPACE_TEMPLATES } = require('../shared/defaults');
const { domainFromUrl, isAllowedTopLevelUrl, normaliseNavigationInput, sanitiseNavigationUrl } = require('./url');

function makeTabId() {
  return `tab-${randomUUID()}`;
}

function isInternalUrl(url) {
  return url.startsWith('aether://newtab/') || url.startsWith('aether://settings/');
}

function titleForUrl(url) {
  if (url.startsWith('aether://newtab')) return 'New Tab';
  if (url.startsWith('aether://settings')) return 'Settings';
  return domainFromUrl(url) || 'New Tab';
}

class TabManager {
  constructor(options) {
    this.window = options.window;
    this.partition = options.partition;
    this.session = options.session;
    this.getPreferences = options.getPreferences;
    this.onStateChange = options.onStateChange;
    this.onBlocked = options.onBlocked;
    this.onWebContentsCreated = options.onWebContentsCreated;
    this.onExternalProtocol = options.onExternalProtocol;
    this.isAllowedExtensionUrl = options.isAllowedExtensionUrl || (() => false);
    this.onTabActivated = options.onTabActivated || (() => {});
    this.internalPreload = path.join(__dirname, '..', 'preload', 'internal.js');
    this.workspaces = WORKSPACE_TEMPLATES.map((workspace) => ({ ...workspace, tabs: [], activeTabId: null }));
    this.activeWorkspaceId = this.workspaces[0].id;
    this.closedTabs = [];
    this.viewBounds = { x: 14, y: 14, width: 1200, height: 760 };
  }

  async initialise() {
    for (const workspace of this.workspaces) {
      await this.createTab('aether://newtab/', { workspaceId: workspace.id, activate: workspace.id === this.activeWorkspaceId });
    }
    this.emitState();
  }

  get activeWorkspace() {
    return this.workspaces.find((workspace) => workspace.id === this.activeWorkspaceId) || this.workspaces[0];
  }

  get activeTab() {
    const workspace = this.activeWorkspace;
    return workspace.tabs.find((tab) => tab.id === workspace.activeTabId) || workspace.tabs[0] || null;
  }

  getTab(tabId) {
    for (const workspace of this.workspaces) {
      const tab = workspace.tabs.find((candidate) => candidate.id === tabId);
      if (tab) return { tab, workspace };
    }
    return null;
  }

  createView(internal = false) {
    const view = new WebContentsView({
      webPreferences: {
        session: this.session,
        ...(internal ? { preload: this.internalPreload } : {}),
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        experimentalFeatures: false,
        spellcheck: false,
        autoplayPolicy: 'document-user-activation-required',
        safeDialogs: true,
        safeDialogsMessage: 'Aether blocked repeated dialogs from this page.'
      }
    });

    view.setBackgroundColor('#0a1513');
    const userAgent = this.session.getUserAgent().replace(/\sElectron\/[^\s]+/i, '');
    view.webContents.setUserAgent(userAgent);
    this.onWebContentsCreated?.(view.webContents);
    return view;
  }

  async createTab(input = 'aether://newtab/', options = {}) {
    const workspace = this.workspaces.find((candidate) => candidate.id === (options.workspaceId || this.activeWorkspaceId));
    if (!workspace) throw new Error('Unknown workspace');

    const preferences = this.getPreferences();
    const trustedExtension = options.trustedExtension === true && this.isAllowedExtensionUrl(input);
    const navigation = trustedExtension
      ? { url: String(input), strippedCount: 0 }
      : normaliseNavigationInput(input, preferences);
    const internal = isInternalUrl(navigation.url);
    const view = this.createView(internal);
    const tab = {
      id: makeTabId(),
      view,
      title: titleForUrl(navigation.url),
      url: navigation.url,
      domain: domainFromUrl(navigation.url),
      favicon: '',
      isLoading: true,
      canGoBack: false,
      canGoForward: false,
      audio: false,
      muted: false,
      crashed: false,
      blocked: { trackers: 0, cookies: 0, parameters: 0 },
      preview: null,
      internal
    };

    workspace.tabs.push(tab);
    if (!workspace.activeTabId) workspace.activeTabId = tab.id;
    this.attachTabEvents(tab, workspace);
    if (navigation.strippedCount) this.onBlocked?.(view.webContents.id, 'parameters', navigation.strippedCount);

    const activate = options.activate !== false;
    if (activate) {
      if (workspace.id !== this.activeWorkspaceId) this.activeWorkspaceId = workspace.id;
      this.activateTab(tab.id, workspace.id);
    }

    try {
      await view.webContents.loadURL(navigation.url);
    } catch (error) {
      if (tab.view === view && !view.webContents.isDestroyed() && error.code !== 'ERR_ABORTED') {
        tab.isLoading = false;
        tab.title = 'Page unavailable';
        tab.loadError = error.message;
        this.emitState();
      }
    }

    return tab;
  }

  createTrustedExtensionTab(url, options = {}) {
    if (!this.isAllowedExtensionUrl(url)) throw new TypeError('Unrecognised extension URL');
    return this.createTab(url, { ...options, trustedExtension: true });
  }

  attachTabEvents(tab, workspace) {
    const contents = tab.view.webContents;
    const isCurrent = () => tab.view?.webContents === contents && !contents.isDestroyed();
    const refreshNavigationState = () => {
      if (!isCurrent()) return;
      tab.url = contents.getURL() || tab.url;
      tab.domain = domainFromUrl(tab.url);
      tab.canGoBack = contents.navigationHistory?.canGoBack?.() ?? false;
      tab.canGoForward = contents.navigationHistory?.canGoForward?.() ?? false;
      this.emitState();
    };

    contents.on('did-start-loading', () => {
      if (!isCurrent()) return;
      tab.isLoading = true;
      this.emitState();
    });
    contents.on('did-stop-loading', () => {
      if (!isCurrent()) return;
      tab.isLoading = false;
      refreshNavigationState();
    });
    contents.on('did-navigate', (_event, url) => {
      if (!isCurrent()) return;
      tab.url = url;
      tab.domain = domainFromUrl(url);
      tab.blocked = { trackers: 0, cookies: 0, parameters: tab.blocked.parameters || 0 };
      refreshNavigationState();
    });
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (!isCurrent() || !isMainFrame) return;
      tab.url = url;
      tab.domain = domainFromUrl(url);
      refreshNavigationState();
    });
    contents.on('page-title-updated', (event, title) => {
      event.preventDefault();
      if (!isCurrent()) return;
      tab.title = String(title || titleForUrl(tab.url)).slice(0, 180);
      this.emitState();
    });
    contents.on('page-favicon-updated', (_event, favicons) => {
      if (!isCurrent()) return;
      tab.favicon = Array.isArray(favicons) && favicons.length ? favicons[0] : '';
      this.emitState();
    });
    contents.on('media-started-playing', () => {
      if (!isCurrent()) return;
      tab.audio = true;
      this.emitState();
    });
    contents.on('media-paused', () => {
      if (!isCurrent()) return;
      tab.audio = false;
      this.emitState();
    });
    contents.on('render-process-gone', (_event, details) => {
      if (!isCurrent()) return;
      tab.crashed = details.reason !== 'clean-exit';
      tab.isLoading = false;
      this.emitState();
    });

    const guardNavigation = (event, rawUrl) => {
      if (!isCurrent()) {
        event.preventDefault();
        return;
      }
      if (!rawUrl || rawUrl === tab.url) return;
      const extensionUrl = this.isAllowedExtensionUrl(rawUrl);
      if (!extensionUrl && !isAllowedTopLevelUrl(rawUrl)) {
        event.preventDefault();
        this.onExternalProtocol?.(rawUrl);
        return;
      }

      const cleaned = extensionUrl
        ? { url: rawUrl, strippedCount: 0 }
        : sanitiseNavigationUrl(rawUrl, this.getPreferences());
      if (isInternalUrl(cleaned.url) !== tab.internal) {
        event.preventDefault();
        if (cleaned.strippedCount) this.onBlocked?.(contents.id, 'parameters', cleaned.strippedCount);
        this.replaceTabView(tab, workspace, cleaned.url).catch(console.error);
        return;
      }
      if (cleaned.url !== rawUrl) {
        event.preventDefault();
        if (cleaned.strippedCount) this.onBlocked?.(contents.id, 'parameters', cleaned.strippedCount);
        contents.loadURL(cleaned.url).catch(() => {});
      }
    };

    contents.on('will-navigate', guardNavigation);
    contents.on('will-redirect', guardNavigation);
    contents.setWindowOpenHandler(({ url }) => {
      if (!isCurrent()) return { action: 'deny' };
      if (this.isAllowedExtensionUrl(url)) {
        this.createTrustedExtensionTab(url, { workspaceId: workspace.id, activate: true }).catch(console.error);
      } else if (isAllowedTopLevelUrl(url)) {
        this.createTab(url, { workspaceId: workspace.id, activate: true }).catch(console.error);
      } else {
        this.onExternalProtocol?.(url);
      }
      return { action: 'deny' };
    });
  }

  async replaceTabView(tab, workspace, targetUrl) {
    const oldView = tab.view;
    const wasActive = workspace.id === this.activeWorkspaceId && workspace.activeTabId === tab.id;
    if (wasActive) this.window.contentView.removeChildView(oldView);

    tab.internal = isInternalUrl(targetUrl);
    tab.view = this.createView(tab.internal);
    tab.title = titleForUrl(targetUrl);
    tab.url = targetUrl;
    tab.domain = domainFromUrl(targetUrl);
    tab.isLoading = true;
    tab.favicon = '';
    this.attachTabEvents(tab, workspace);

    if (wasActive) {
      this.window.contentView.addChildView(tab.view, 0);
      tab.view.setBounds(this.viewBounds);
      tab.view.webContents.focus();
    }
    if (!oldView.webContents.isDestroyed()) oldView.webContents.close();
    await tab.view.webContents.loadURL(targetUrl);
    this.emitState();
  }

  activateTab(tabId, workspaceId = this.activeWorkspaceId) {
    const workspace = this.workspaces.find((candidate) => candidate.id === workspaceId);
    const tab = workspace?.tabs.find((candidate) => candidate.id === tabId);
    if (!workspace || !tab) return false;

    const previous = this.activeTab;
    if (previous?.view && previous !== tab) this.window.contentView.removeChildView(previous.view);

    this.activeWorkspaceId = workspace.id;
    workspace.activeTabId = tab.id;
    this.window.contentView.addChildView(tab.view, 0);
    tab.view.setBounds(this.viewBounds);
    tab.view.webContents.focus();
    this.onTabActivated(tab.view.webContents);
    this.emitState();
    return true;
  }

  switchWorkspace(workspaceId) {
    const workspace = this.workspaces.find((candidate) => candidate.id === workspaceId);
    if (!workspace) return false;
    const previous = this.activeTab;
    if (previous?.view) this.window.contentView.removeChildView(previous.view);
    this.activeWorkspaceId = workspace.id;
    if (!workspace.tabs.some((tab) => tab.id === workspace.activeTabId) && workspace.tabs[0]) {
      workspace.activeTabId = workspace.tabs[0].id;
    }
    const next = this.activeTab;
    if (next) {
      this.window.contentView.addChildView(next.view, 0);
      next.view.setBounds(this.viewBounds);
      next.view.webContents.focus();
      this.onTabActivated(next.view.webContents);
    }
    this.emitState();
    return true;
  }

  cycleWorkspace() {
    const index = this.workspaces.findIndex((workspace) => workspace.id === this.activeWorkspaceId);
    const next = this.workspaces[(index + 1) % this.workspaces.length];
    return this.switchWorkspace(next.id);
  }

  async closeTab(tabId = this.activeTab?.id) {
    const found = this.getTab(tabId);
    if (!found) return false;
    const { tab, workspace } = found;
    const selectedInWorkspace = workspace.activeTabId === tab.id;
    const wasDisplayed = workspace.id === this.activeWorkspaceId && selectedInWorkspace;
    const index = workspace.tabs.indexOf(tab);
    workspace.tabs.splice(index, 1);
    if (selectedInWorkspace) workspace.activeTabId = null;
    this.closedTabs.unshift({ url: tab.url, workspaceId: workspace.id });
    this.closedTabs = this.closedTabs.slice(0, 20);

    this.window.contentView.removeChildView(tab.view);
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();

    if (!workspace.tabs.length) {
      await this.createTab('aether://newtab/', { workspaceId: workspace.id, activate: wasDisplayed });
    } else if (selectedInWorkspace) {
      const replacement = workspace.tabs[Math.min(index, workspace.tabs.length - 1)];
      workspace.activeTabId = replacement.id;
      if (wasDisplayed) this.activateTab(replacement.id, workspace.id);
    }
    this.emitState();
    return true;
  }

  activateByContents(contents) {
    if (!contents) return false;
    for (const workspace of this.workspaces) {
      const tab = workspace.tabs.find((candidate) => candidate.view.webContents === contents);
      if (tab) return this.activateTab(tab.id, workspace.id);
    }
    return false;
  }

  closeByContents(contents) {
    if (!contents) return false;
    for (const workspace of this.workspaces) {
      const tab = workspace.tabs.find((candidate) => candidate.view.webContents === contents);
      if (tab) return this.closeTab(tab.id);
    }
    return false;
  }

  async reopenClosedTab() {
    const closed = this.closedTabs.shift();
    if (!closed) return this.createTab();
    return this.createTab(closed.url, { workspaceId: closed.workspaceId, activate: true });
  }

  clearClosedTabs() {
    this.closedTabs = [];
  }

  navigate(input) {
    const tab = this.activeTab;
    if (!tab) return false;
    const navigation = normaliseNavigationInput(input, this.getPreferences());
    if (navigation.strippedCount) this.onBlocked?.(tab.view.webContents.id, 'parameters', navigation.strippedCount);
    tab.isLoading = true;
    const found = this.getTab(tab.id);
    const navigationPromise = isInternalUrl(navigation.url) === tab.internal
      ? tab.view.webContents.loadURL(navigation.url)
      : this.replaceTabView(tab, found.workspace, navigation.url);
    navigationPromise.catch((error) => {
      if (error.code !== 'ERR_ABORTED') {
        tab.isLoading = false;
        tab.loadError = error.message;
        this.emitState();
      }
    });
    this.emitState();
    return true;
  }

  back() {
    const contents = this.activeTab?.view.webContents;
    if (contents?.navigationHistory?.canGoBack()) contents.navigationHistory.goBack();
  }

  forward() {
    const contents = this.activeTab?.view.webContents;
    if (contents?.navigationHistory?.canGoForward()) contents.navigationHistory.goForward();
  }

  reload() {
    const contents = this.activeTab?.view.webContents;
    if (contents && !contents.isDestroyed()) contents.reload();
  }

  toggleMute(tabId = this.activeTab?.id) {
    const found = this.getTab(tabId);
    if (!found) return false;
    found.tab.muted = !found.tab.muted;
    found.tab.view.webContents.setAudioMuted(found.tab.muted);
    this.emitState();
    return true;
  }

  openDevTools() {
    const contents = this.activeTab?.view.webContents;
    if (contents && !contents.isDestroyed()) contents.openDevTools({ mode: 'detach' });
  }

  setBounds(bounds) {
    this.viewBounds = { ...bounds };
    if (this.activeTab?.view) this.activeTab.view.setBounds(this.viewBounds);
  }

  markBlocked(webContentsId, category, amount = 1) {
    for (const workspace of this.workspaces) {
      const tab = workspace.tabs.find((candidate) => candidate.view.webContents.id === webContentsId);
      if (!tab || !Object.hasOwn(tab.blocked, category)) continue;
      tab.blocked[category] += amount;
      this.emitState();
      return true;
    }
    return false;
  }

  getTopLevelUrl(webContentsId) {
    for (const workspace of this.workspaces) {
      const tab = workspace.tabs.find((candidate) => candidate.view.webContents.id === webContentsId);
      if (tab) return tab.url;
    }
    return '';
  }

  async capturePreviews() {
    const workspace = this.activeWorkspace;
    await Promise.all(workspace.tabs.map(async (tab) => {
      try {
        if (tab.view.webContents.isDestroyed()) return;
        const image = await tab.view.webContents.capturePage();
        tab.preview = image.resize({ width: 480, quality: 'good' }).toDataURL();
      } catch {
        tab.preview = null;
      }
    }));
    this.emitState();
  }

  serialise() {
    const active = this.activeTab;
    return {
      activeWorkspaceId: this.activeWorkspaceId,
      activeTab: active ? this.serialiseTab(active, true) : null,
      workspaces: this.workspaces.map((workspace) => ({
        id: workspace.id,
        name: workspace.name,
        accent: workspace.accent,
        tabs: workspace.tabs.map((tab) => this.serialiseTab(tab, tab.id === workspace.activeTabId))
      }))
    };
  }

  serialiseTab(tab, active) {
    return {
      id: tab.id,
      title: tab.title,
      url: tab.url,
      domain: tab.domain,
      favicon: tab.favicon,
      active,
      isLoading: tab.isLoading,
      canGoBack: tab.canGoBack,
      canGoForward: tab.canGoForward,
      audio: tab.audio,
      muted: tab.muted,
      crashed: tab.crashed,
      loadError: tab.loadError || null,
      blockedCount: tab.blocked.trackers + tab.blocked.cookies + tab.blocked.parameters,
      blocked: { ...tab.blocked },
      preview: tab.preview
    };
  }

  emitState() {
    this.onStateChange?.();
  }

  destroy(detachFromWindow = true) {
    for (const workspace of this.workspaces) {
      for (const tab of workspace.tabs) {
        if (detachFromWindow && !this.window.isDestroyed()) this.window.contentView.removeChildView(tab.view);
        if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
      }
      workspace.tabs = [];
    }
  }
}

module.exports = { TabManager };
