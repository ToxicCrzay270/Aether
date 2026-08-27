(function startSurface() {
  "use strict";

  const {
    activeWorkspace,
    applyPreferences,
    clamp,
    domainColor,
    el,
    icon,
    iconButton,
    initialFrom,
    safeText,
    typeOfStateValue,
    workspaceTabs,
  } = globalThis.AetherCommon;

  const surfaceRoot = document.getElementById("surface-root");
  const statusRegion = document.getElementById("surface-status");
  const requestedSurface = new URLSearchParams(location.search).get("surface");
  const validSurfaces = new Set(["chrome", "sidebar", "popover", "overlay"]);
  const surface = validSurfaces.has(requestedSurface) ? requestedSurface : "chrome";
  const bridge = globalThis.aetherUI;

  const DEFAULT_STATE = Object.freeze({
    preferences: Object.freeze({
      theme: "dark",
      accent: "#8fe5d2",
      transparency: 0.88,
      blur: 20,
      radius: 22,
      animations: true,
      autoHide: false,
      privacy: Object.freeze({
        blockTrackers: true,
        blockThirdPartyCookies: true,
        stripTrackingParams: true,
        doNotTrack: true,
        httpsOnly: true,
      }),
    }),
    workspaces: Object.freeze([Object.freeze({
      id: "default",
      name: "Aether",
      accent: "#8fe5d2",
      tabs: Object.freeze([]),
    })]),
    activeWorkspaceId: "default",
    activeTab: null,
    overlay: null,
    popover: null,
    sidebar: false,
    sidePanel: "Tabs",
    privacy: Object.freeze({ blockedTotal: 0, trackers: 0, cookies: 0, parameters: 0 }),
    downloads: Object.freeze([]),
    extensions: Object.freeze([]),
    privateMode: false,
    fullscreen: false,
  });

  const queries = { spotlight: "", palette: "", tabs: "" };
  let state = DEFAULT_STATE;
  let selectedResult = 0;
  let tabWorkspaceFilter = null;
  let lastOverlayType = null;
  let focusPopoverOnRender = false;
  let lastPointerAt = Date.now();
  let autoHidden = false;
  let commandBusy = false;
  const CHROME_SURFACES = new Set(["chrome"]);
  let activityChannel = null;
  if (CHROME_SURFACES.has(surface) && typeof BroadcastChannel === "function") {
    try {
      activityChannel = new BroadcastChannel("aether-ui-activity");
    } catch {
      activityChannel = null;
    }
  }

  document.body.dataset.surface = surface;

  function announce(message) {
    statusRegion.textContent = "";
    requestAnimationFrame(() => { statusRegion.textContent = String(message || ""); });
  }

  function normalizeState(nextState) {
    if (!nextState || typeof nextState !== "object") return state;
    return {
      ...DEFAULT_STATE,
      ...nextState,
      preferences: { ...DEFAULT_STATE.preferences, ...(nextState.preferences || {}) },
      privacy: { ...DEFAULT_STATE.privacy, ...(nextState.privacy || {}) },
      workspaces: Array.isArray(nextState.workspaces) ? nextState.workspaces : DEFAULT_STATE.workspaces,
      downloads: Array.isArray(nextState.downloads) ? nextState.downloads : DEFAULT_STATE.downloads,
      extensions: Array.isArray(nextState.extensions) ? nextState.extensions : DEFAULT_STATE.extensions,
    };
  }

  async function sendCommand(name, payload) {
    if (!bridge || typeof bridge.command !== "function") {
      announce("Browser controls are unavailable in this preview.");
      return;
    }

    commandBusy = true;
    surfaceRoot.setAttribute("aria-busy", "true");
    lastPointerAt = Date.now();
    autoHidden = false;
    syncAutoHideClass();

    try {
      await Promise.resolve(bridge.command(name, payload));
    } catch (error) {
      announce(error && error.message ? error.message : "The browser could not complete that action.");
    } finally {
      commandBusy = false;
      surfaceRoot.setAttribute("aria-busy", "false");
    }
  }

  function openOverlay(type) {
    selectedResult = 0;
    sendCommand("open-overlay", { type });
  }

  function openPopover(type) {
    sendCommand("open-popover", { type });
  }

  function divider() {
    return el("span", { className: "island-divider", "aria-hidden": "true" });
  }

  function makeFavicon(value, color) {
    return el("span", {
      className: "favicon",
      text: initialFrom(value),
      style: { "--favicon-color": color || domainColor(value) },
      "aria-hidden": "true",
    });
  }

  function getActiveTab() {
    if (state.activeTab && typeof state.activeTab === "object") return state.activeTab;
    const workspace = activeWorkspace(state);
    return workspace && Array.isArray(workspace.tabs) ? workspace.tabs.find((tab) => tab.active) || workspace.tabs[0] || null : null;
  }

  function renderNavigation() {
    const workspace = activeWorkspace(state);
    const tabs = workspace && Array.isArray(workspace.tabs) ? workspace.tabs : [];
    const activeTab = getActiveTab();

    const navActions = el("nav", { className: "island nav-actions", "aria-label": "Navigation controls" }, [
      iconButton("arrowLeft", "Back", () => sendCommand("back")),
      iconButton("arrowRight", "Forward", () => sendCommand("forward")),
      iconButton("reload", "Reload", () => sendCommand("reload")),
      divider(),
      iconButton("search", "Search or enter address", () => sendCommand("focus-address")),
      iconButton("sidebar", state.sidebar ? "Hide sidebar" : "Show sidebar", () => sendCommand("toggle-sidebar")),
    ]);

    navActions.children[0].disabled = activeTab ? activeTab.canGoBack === false : true;
    navActions.children[1].disabled = activeTab ? activeTab.canGoForward === false : true;

    const workspaceChip = el("button", {
      className: "workspace-chip",
      type: "button",
      title: "Switch workspace",
      "aria-label": `Current workspace: ${safeText(workspace && workspace.name, "Aether")}. Switch workspace`,
      onClick: () => sendCommand("cycle-workspace"),
    }, [
      el("span", {
        className: "workspace-dot",
        style: { "--workspace-accent": safeText(workspace && workspace.accent, state.preferences.accent) },
        "aria-hidden": "true",
      }),
      el("span", { className: "workspace-name", text: safeText(workspace && workspace.name, "Aether") }),
    ]);

    const pills = el("div", { className: "tab-pills", role: "group", "aria-label": "Open tabs" });
    if (!tabs.length) {
      pills.append(el("span", { className: "tab-pill is-active", "aria-hidden": "true" }));
    } else {
      for (const tab of tabs.slice(0, 12)) {
        const isActive = Boolean(tab.active || (getActiveTab() && getActiveTab().id === tab.id));
        pills.append(el("button", {
          className: `tab-pill${isActive ? " is-active" : ""}`,
          type: "button",
          title: safeText(tab.title, "Untitled tab"),
          "aria-label": `${safeText(tab.title, "Untitled tab")}${isActive ? ", active" : ""}`,
          "aria-pressed": String(isActive),
          onClick: () => isActive
            ? openOverlay("tabs")
            : sendCommand("select-tab", { tabId: tab.id, workspaceId: workspace.id }),
        }));
      }
    }

    const workspaceIsland = el("section", { className: "island workspace-island", "aria-label": "Workspace and tabs" }, [
      workspaceChip,
      divider(),
      pills,
      iconButton("plus", "New tab", () => sendCommand("new-tab"), "icon-button new-tab-button"),
    ]);

    return el("div", { className: "chrome-cluster navigation-cluster" }, [navActions, workspaceIsland]);
  }

  function updateClock() {
    const timeNode = document.getElementById("aether-clock-time");
    const dateNode = document.getElementById("aether-clock-date");
    if (!timeNode || !dateNode) return;
    const now = new Date();
    timeNode.textContent = new Intl.DateTimeFormat(undefined, {
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).format(now);
    dateNode.textContent = new Intl.DateTimeFormat(undefined, {
      weekday: "long", month: "long", day: "2-digit",
    }).format(now);
  }

  function renderStatus() {
    const privacyTotal = Math.max(0, Number(state.privacy.blockedTotal) || 0);
    const privacyLabel = state.privateMode ? "Private" : privacyTotal ? `${privacyTotal} blocked` : "Protected";
    const island = el("section", { className: "island status-island", "aria-label": "Browser status" }, [
      el("div", { className: "clock-block" }, [
        el("time", { id: "aether-clock-time", className: "clock-time", text: "--:--:--" }),
        el("time", { id: "aether-clock-date", className: "clock-date", text: "" }),
      ]),
      el("div", { className: "status-privacy", title: privacyLabel }, [
        icon(state.privateMode ? "eyeOff" : "shield"),
        el("span", { text: privacyLabel }),
      ]),
    ]);
    return el("div", { className: "chrome-cluster status-cluster" }, island);
  }

  function activeDownload() {
    return state.downloads.find((download) => ["progressing", "active", "downloading", "paused"].includes(String(download.state).toLocaleLowerCase())) || null;
  }

  function renderControl() {
    const blocked = Math.max(0, Number(state.privacy.blockedTotal) || 0);
    const activeExtensions = state.extensions.filter((extension) => extension.status === "active").length;
    const download = activeDownload();
    const downloadPercent = download ? Math.round(clamp(download.percent, 0, 100, 0)) : null;
    const activeTab = getActiveTab();

    const privacyButton = el("button", {
      className: "status-button is-accent",
      type: "button",
      title: state.privateMode ? `${blocked} tracking attempts blocked` : `${activeExtensions} privacy extensions active`,
      "aria-label": state.privateMode ? `Privacy protection, ${blocked} blocked` : `Privacy protection, ${activeExtensions} extensions active`,
      onClick: () => openPopover("privacy"),
    }, [icon("shield"), el("span", { className: "status-count", text: state.privateMode ? blocked : activeExtensions })]);

    const downloadsButton = el("button", {
      className: `status-button${download ? " is-accent" : ""}`,
      type: "button",
      title: download ? `Download ${downloadPercent} percent` : "Downloads",
      "aria-label": download ? `Downloads, active download ${downloadPercent} percent` : "Downloads",
      onClick: () => openPopover("downloads"),
      style: { "--download-progress": String(downloadPercent || 0) },
    }, [
      icon("download"),
      downloadPercent == null ? null : el("span", { className: "status-count", text: `${downloadPercent}%` }),
      download ? el("span", { className: "download-progress-ring", "aria-hidden": "true" }) : null,
    ]);

    const extensionsButton = el("button", {
      className: "status-button",
      type: "button",
      title: "Manage extensions",
      "aria-label": "Manage extensions",
      "aria-haspopup": "dialog",
      "aria-expanded": String(state.popover === "extensions"),
      onClick: () => openPopover("extensions"),
    }, icon("puzzle"));

    const controls = [privacyButton, downloadsButton, extensionsButton];
    if (activeTab && activeTab.audio) {
      controls.push(el("button", {
        className: "status-button",
        type: "button",
        title: activeTab.muted ? "Tab audio is muted" : "This tab is playing audio",
        "aria-label": activeTab.muted ? "Tab audio muted" : "Tab playing audio",
        onClick: () => sendCommand("run-command", { id: "toggle-tab-mute" }),
      }, icon("volume")));
    }
    controls.push(divider());
    controls.push(el("button", {
      className: "status-button menu-trigger",
      type: "button",
      dataset: { essential: "true" },
      title: "Aether menu",
      "aria-label": "Open Aether menu",
      onClick: () => openPopover("menu"),
    }, icon("menu")));

    const controlIsland = el("section", { className: "island control-island", "aria-label": "Browser controls" }, controls);
    const windowIsland = el("section", { className: "island window-actions", "aria-label": "Window controls" }, [
      el("span", { className: "window-drag-handle", title: "Drag window", "aria-hidden": "true" }, [
        el("span", { className: "window-drag-grip" }),
      ]),
      iconButton("minimize", "Minimize", () => sendCommand("window-action", { action: "minimize" }), "window-button"),
      iconButton(state.fullscreen || state.maximized ? "restore" : "maximize", state.fullscreen || state.maximized ? "Restore" : "Maximize", () => sendCommand("window-action", { action: state.fullscreen ? "restore" : "maximize" }), "window-button"),
      iconButton("close", "Close window", () => sendCommand("window-action", { action: "close" }), "window-button close-window"),
    ]);

    return el("div", { className: "chrome-cluster control-cluster" }, [controlIsland, windowIsland]);
  }

  function renderChrome() {
    return el("div", { className: "chrome-surface", "aria-label": "Browser chrome" }, [
      renderNavigation(),
      renderStatus(),
      renderControl(),
    ]);
  }

  const SIDE_PANELS = Object.freeze([
    { id: "Tabs", short: "TA", label: "Tabs" },
    { id: "Bookmarks", short: "BO", label: "Bookmarks" },
    { id: "History", short: "HI", label: "History" },
    { id: "Downloads", short: "DO", label: "Downloads" },
    { id: "Notes", short: "NO", label: "Notes" },
    { id: "Reading", short: "RE", label: "Reading list" },
  ]);

  function renderSidebarTabs(container) {
    const workspace = activeWorkspace(state);
    const tabs = workspace && Array.isArray(workspace.tabs) ? workspace.tabs : [];
    if (!tabs.length) {
      container.append(el("p", { className: "sidebar-empty", text: "No tabs are open in this workspace." }));
      return;
    }

    for (const tab of tabs) {
      const isActive = Boolean(tab.active || (getActiveTab() && getActiveTab().id === tab.id));
      container.append(el("button", {
        className: `sidebar-row${isActive ? " is-active" : ""}`,
        type: "button",
        onClick: () => sendCommand("select-tab", { tabId: tab.id, workspaceId: workspace.id }),
      }, [
        makeFavicon(tab.title || tab.domain, domainColor(tab.domain || tab.url)),
        el("span", { className: "row-copy" }, [
          el("span", { className: "row-title", text: safeText(tab.title, "Untitled tab") }),
          el("span", { className: "row-subtitle", text: safeText(tab.domain || tab.url, "New tab") }),
        ]),
        tab.audio ? icon("volume") : null,
      ]));
    }
  }

  function renderSidebarDownloads(container) {
    if (!state.downloads.length) {
      container.append(el("p", { className: "sidebar-empty", text: "Downloaded files will appear here." }));
      return;
    }

    for (const download of state.downloads) {
      const percent = Math.round(clamp(download.percent, 0, 100, download.state === "completed" ? 100 : 0));
      container.append(el("div", { className: "sidebar-row" }, [
        makeFavicon("D", "var(--accent-primary)"),
        el("span", { className: "row-copy" }, [
          el("span", { className: "row-title", text: safeText(download.filename, "Download") }),
          el("span", { className: "row-subtitle", text: `${safeText(download.state, "Pending")} · ${percent}%` }),
        ]),
      ]));
    }
  }

  function renderSidebar() {
    if (!state.sidebar) return null;

    const requestedPanel = safeText(state.sidePanel, "Tabs").toLocaleLowerCase();
    const activePanel = SIDE_PANELS.find((panel) => panel.id.toLocaleLowerCase() === requestedPanel || panel.label.toLocaleLowerCase() === requestedPanel) || SIDE_PANELS[0];
    const header = el("div", { className: "sidebar-header", role: "group", "aria-label": "Sidebar panels" });

    for (const panel of SIDE_PANELS) {
      header.append(el("button", {
        className: "sidebar-panel-tab",
        type: "button",
        title: panel.label,
        "aria-label": panel.label,
        "aria-pressed": String(panel.id === activePanel.id),
        onClick: () => sendCommand("set-side-panel", { panel: panel.id }),
      }, panel.short));
    }

    const list = el("div", { className: "sidebar-list" });
    if (activePanel.id === "Tabs") renderSidebarTabs(list);
    else if (activePanel.id === "Downloads") renderSidebarDownloads(list);
    else {
      const emptyMessages = {
        Bookmarks: "Your bookmarks will appear here.",
        History: "Browsing history is empty or disabled.",
        Notes: "Private local notes will appear here.",
        Reading: "Your reading list will appear here.",
      };
      list.append(el("p", { className: "sidebar-empty", text: emptyMessages[activePanel.id] || "Nothing here yet." }));
    }

    const body = el("div", { className: "sidebar-body" }, [
      el("h2", { className: "section-caption", text: activePanel.label }),
      list,
    ]);
    const footer = el("div", { className: "sidebar-footer" }, el("button", {
      className: "sidebar-new-tab",
      type: "button",
      onClick: () => sendCommand("new-tab"),
    }, [icon("plus"), el("span", { text: "New Tab" })]));

    return el("aside", { className: "sidebar-shell glass-panel", "aria-label": "Aether sidebar" }, [header, body, footer]);
  }

  const PRIVACY_TOGGLES = Object.freeze([
    { path: "privacy.stripTrackingParams", label: "Strip tracking parameters" },
    { path: "privacy.httpsOnly", label: "HTTPS-only mode" },
  ]);

  function renderPrivacyPopover() {
    const privacy = state.privacy || {};
    const privacyPrefs = state.preferences.privacy || {};
    const total = Math.max(0, Number(privacy.blockedTotal) || 0);
    const activeExtensions = state.extensions.filter((extension) => extension.status === "active").length;
    const shell = el("section", { className: "popover-shell", role: "dialog", tabIndex: -1, "aria-label": "Privacy protection" });

    shell.append(el("header", { className: "popover-heading" }, [
      el("h2", { className: "section-caption", text: "Privacy protection" }),
      el("span", { className: "popover-total", text: state.privateMode ? total : activeExtensions }),
    ]));
    shell.append(el("div", { className: "privacy-hero" }, [
      icon(state.privateMode ? "eyeOff" : "shield"),
      el("div", {}, [
        el("strong", { text: state.privateMode ? "Private session" : `${activeExtensions} privacy extensions active` }),
        el("span", {
          text: state.privateMode
            ? (total === 1 ? "1 tracking attempt blocked" : `${total} tracking attempts blocked`)
            : "AdGuard and Privacy Badger provide detailed blocking controls.",
        }),
      ]),
    ]));

    const metrics = el("div", { className: "metric-list", "aria-label": "Blocked items" });
    const metricEntries = state.privateMode
      ? [["Trackers", privacy.trackers], ["Third-party cookies", privacy.cookies], ["Tracking parameters", privacy.parameters]]
      : [["Aether URL cleanups", privacy.parameters], ["Active extensions", activeExtensions]];
    for (const [label, value] of metricEntries) {
      metrics.append(el("div", { className: "metric-row" }, [
        el("span", { className: "metric-label", text: label }),
        el("span", { className: "metric-value", text: Math.max(0, Number(value) || 0) }),
      ]));
    }
    shell.append(metrics);

    const toggles = el("div", { className: "privacy-toggle-list", "aria-label": "Privacy settings" });
    for (const toggle of PRIVACY_TOGGLES) {
      const key = toggle.path.split(".")[1];
      const enabled = privacyPrefs[key] !== false;
      toggles.append(el("button", {
        className: "privacy-toggle-row",
        type: "button",
        role: "switch",
        "aria-checked": String(enabled),
        onClick: () => sendCommand("update-preference", { path: toggle.path, value: !enabled }),
      }, [
        el("span", { className: "metric-label", text: toggle.label }),
        el("span", { className: "mini-switch", "aria-hidden": "true" }),
      ]));
    }
    shell.append(toggles);
    shell.append(el("p", {
      className: "privacy-note",
      text: state.privateMode
        ? "Private protection runs in the temporary session."
        : "Aether sends no browsing telemetry. Built-in extensions keep their own settings locally.",
    }));
    shell.append(el("button", {
      className: "menu-row",
      type: "button",
      onClick: () => sendCommand("clear-data"),
    }, [icon("trash"), el("span", { className: "menu-label", text: "Clear browsing data…" })]));
    return shell;
  }

  function renderDownloadsPopover() {
    const shell = el("section", { className: "popover-shell", role: "dialog", tabIndex: -1, "aria-label": "Downloads" });
    shell.append(el("header", { className: "popover-heading" }, [
      el("h2", { className: "section-caption", text: "Downloads" }),
      el("span", { className: "popover-total", text: state.downloads.length }),
    ]));

    const list = el("div", { className: "download-list" });
    if (!state.downloads.length) {
      list.append(el("p", { className: "popover-empty", text: "No downloads yet." }));
    } else {
      for (const download of state.downloads) {
        const percent = Math.round(clamp(download.percent, 0, 100, download.state === "completed" ? 100 : 0));
        list.append(el("div", { className: "download-row" }, [
          icon("download"),
          el("div", { className: "download-copy" }, [
            el("div", { className: "download-name", text: safeText(download.filename, "Download") }),
            el("div", { className: "download-meta" }, [
              el("span", { text: safeText(download.state, "Pending") }),
              el("span", { className: "download-percent mono", text: `${percent}%` }),
            ]),
            el("div", { className: "progress-track", role: "progressbar", "aria-label": safeText(download.filename, "Download"), "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(percent) },
              el("div", { className: "progress-fill", style: { "--progress": `${percent}%` } })),
          ]),
        ]));
      }
    }
    shell.append(list);
    return shell;
  }

  function renderExtensionsPopover() {
    const extensions = Array.isArray(state.extensions) ? state.extensions : [];
    const activeCount = extensions.filter((extension) => extension.status === "active").length;
    const shell = el("section", {
      className: "popover-shell extensions-shell",
      role: "dialog",
      tabIndex: -1,
      "aria-labelledby": "extensions-popover-title",
    });
    shell.append(el("header", { className: "popover-heading" }, [
      el("h2", { id: "extensions-popover-title", className: "section-caption", text: "Extensions" }),
      el("span", { className: "popover-total", text: String(activeCount) }),
    ]));
    const list = el("div", { className: "extension-list", role: "list" });
    for (const extension of extensions) {
      const active = extension.status === "active";
      const statusCopy = {
        active: "Active",
        loading: "Starting…",
        pending: "Waiting…",
        unavailable: "Not in private mode",
        error: "Needs attention",
      }[extension.status] || "Unavailable";
      list.append(el("button", {
        className: `extension-row is-${safeText(extension.status, "unavailable")}`,
        type: "button",
        role: "listitem",
        disabled: !active,
        title: active ? `Open ${safeText(extension.name, "extension")} controls` : safeText(extension.detail, statusCopy),
        onClick: () => sendCommand("open-extension", { key: safeText(extension.key) }),
      }, [
        makeFavicon(extension.name, active ? "var(--accent-primary)" : "var(--text-muted)"),
        el("span", { className: "extension-copy" }, [
          el("strong", { text: safeText(extension.name, "Bundled extension") }),
          el("span", { className: "extension-meta", text: `${safeText(extension.version, "")} · ${statusCopy}` }),
        ]),
        active ? icon("chevronRight") : null,
      ]));
    }
    if (!extensions.length) {
      list.append(el("div", { className: "extensions-empty" }, [
        icon("puzzle"),
        el("p", { text: "Extension status is still loading." }),
      ]));
    }
    shell.append(list);
    if (state.privateMode) {
      shell.append(el("p", {
        className: "privacy-note",
        text: "Private windows stay memory-only, so persistent Chromium extensions are disabled here.",
      }));
    }
    shell.append(el("button", {
      className: "menu-row",
      type: "button",
      onClick: () => sendCommand("open-settings", { section: "extensions" }),
    }, [
      icon("settings"),
      el("span", { className: "menu-label", text: "Manage extensions" }),
      icon("chevronRight"),
    ]));
    return shell;
  }

  function renderMenuPopover() {
    const shell = el("section", { className: "popover-shell menu-shell", role: "dialog", tabIndex: -1, "aria-label": "Aether menu" });
    const list = el("div", { className: "menu-list", role: "group", "aria-label": "Browser actions" });
    const items = [
      { icon: "plus", label: "New tab", key: "Ctrl T", action: () => sendCommand("new-tab") },
      { icon: "eyeOff", label: "New private window", key: "Ctrl Shift N", action: () => sendCommand("run-command", { id: "new-private-window" }) },
      { separator: true },
      { icon: "tabs", label: "Search tabs", key: "Ctrl Tab", action: () => openOverlay("tabs") },
      { icon: "download", label: "Downloads", key: "Ctrl J", action: () => openPopover("downloads") },
      { icon: "palette", label: "Command palette", key: "Ctrl Shift P", action: () => openOverlay("palette") },
      { separator: true },
      { icon: "sidebar", label: state.sidebar ? "Hide sidebar" : "Show sidebar", key: "Ctrl B", action: () => sendCommand("toggle-sidebar") },
      { icon: "settings", label: "Settings", key: "", action: () => sendCommand("run-command", { id: "open-settings" }) },
      { separator: true },
      { icon: "trash", label: "Clear browsing data…", key: "", action: () => sendCommand("clear-data") },
      { icon: "info", label: "Developer tools", key: "F12", action: () => sendCommand("run-command", { id: "developer-tools" }) },
    ];

    for (const item of items) {
      if (item.separator) {
        list.append(el("div", { className: "menu-separator", role: "separator" }));
        continue;
      }
      list.append(el("button", {
        className: "menu-row",
        type: "button",
        onClick: item.action,
      }, [
        icon(item.icon),
        el("span", { className: "menu-label", text: item.label }),
        item.key ? el("span", { className: "menu-shortcut", text: item.key }) : null,
      ]));
    }
    shell.append(list);
    return shell;
  }

  function renderPopover() {
    const type = typeOfStateValue(state.popover);
    if (type === "privacy") return renderPrivacyPopover();
    if (type === "downloads") return renderDownloadsPopover();
    if (type === "extensions") return renderExtensionsPopover();
    if (type === "menu") return renderMenuPopover();
    return null;
  }

  function fuzzyMatch(items, query, accessor) {
    if (globalThis.AetherFuzzy && typeof globalThis.AetherFuzzy.fuzzyFilter === "function") {
      return globalThis.AetherFuzzy.fuzzyFilter(items, query, accessor);
    }

    // The custom protocol should expose src/shared/fuzzy.js. This conservative
    // fallback keeps the UI usable if a development protocol handler does not.
    const needle = String(query || "").toLocaleLowerCase();
    return items
      .map((item, index) => ({ item, index, score: String(accessor(item)).toLocaleLowerCase().includes(needle) ? needle.length : -1 }))
      .filter((entry) => entry.score >= 0);
  }

  function overlayInputId(type = typeOfStateValue(state.overlay)) {
    if (type === "spotlight") return "spotlight-input";
    if (type === "palette" || type === "command-palette") return "palette-input";
    if (type === "tabs" || type === "tab-overview") return "tabs-input";
    return null;
  }

  function refreshOverlayAndFocus(inputId, selectionStart, selectionEnd, options = {}) {
    const focusInput = options.focusInput !== false;
    const focusedElement = document.activeElement;
    const focusedKey = focusedElement && focusedElement.dataset && focusedElement.dataset.focusKey;
    const input = document.getElementById(inputId);
    const freshHost = renderOverlay();
    const resultSelector = {
      "spotlight-input": "#spotlight-results",
      "palette-input": "#palette-results",
      "tabs-input": ".tab-grid",
    }[inputId];
    const currentResults = resultSelector && surfaceRoot.querySelector(resultSelector);
    const freshResults = resultSelector && freshHost && freshHost.querySelector(resultSelector);
    const freshInput = freshHost && freshHost.querySelector(`#${inputId}`);

    if (!input || !freshInput || !currentResults || !freshResults) {
      render();
      const replacement = document.getElementById(inputId);
      if (focusInput && replacement) replacement.focus({ preventScroll: true });
      return;
    }

    const previousScrollTop = currentResults.scrollTop;
    currentResults.replaceWith(freshResults);
    freshResults.scrollTop = previousScrollTop;
    for (const attribute of ["aria-activedescendant", "aria-expanded"]) {
      const value = freshInput.getAttribute(attribute);
      if (value == null) input.removeAttribute(attribute);
      else input.setAttribute(attribute, value);
    }

    if (inputId === "tabs-input") {
      const currentFilters = surfaceRoot.querySelector(".workspace-filter-list");
      const freshFilters = freshHost.querySelector(".workspace-filter-list");
      if (currentFilters && freshFilters) currentFilters.replaceWith(freshFilters);
    }

    if (focusInput) {
      input.value = freshInput.value;
      input.focus({ preventScroll: true });
      const fallback = input.value.length;
      const start = Number.isInteger(selectionStart) ? selectionStart : fallback;
      const end = Number.isInteger(selectionEnd) ? selectionEnd : start;
      input.setSelectionRange(Math.min(start, fallback), Math.min(end, fallback));
    } else if (focusedKey) {
      const replacement = [...surfaceRoot.querySelectorAll("[data-focus-key]")]
        .find((element) => element.dataset.focusKey === focusedKey);
      if (replacement) replacement.focus({ preventScroll: true });
      else input.focus({ preventScroll: true });
    }
    const selected = freshResults.querySelector("[aria-selected='true']");
    if (selected) selected.scrollIntoView({ block: "nearest" });
  }

  function overlayScaffold(panel, label) {
    const scrim = el("button", {
      className: "overlay-scrim",
      type: "button",
      tabIndex: -1,
      "aria-label": `Close ${label}`,
      onClick: () => openOverlay(null),
    });
    return el("div", { className: "overlay-host" }, [scrim, panel]);
  }

  function spotlightSuggestions() {
    const query = queries.spotlight.trim();
    const optionalSuggestions = Array.isArray(state.suggestions) ? state.suggestions : [];
    const tabSuggestions = workspaceTabs(state).map(({ tab, workspace }) => ({
      id: `tab:${workspace.id}:${tab.id}`,
      title: safeText(tab.title, "Untitled tab"),
      url: safeText(tab.url || tab.domain, "New tab"),
      domain: safeText(tab.domain || tab.url, "New tab"),
      kind: "Open tab",
      color: domainColor(tab.domain || tab.url),
      action: () => sendCommand("select-tab", { tabId: tab.id, workspaceId: workspace.id }),
    }));
    const provided = optionalSuggestions.map((suggestion, index) => ({
      id: safeText(suggestion.id, `suggestion:${index}`),
      title: safeText(suggestion.title, suggestion.url || "Suggestion"),
      url: safeText(suggestion.url, ""),
      domain: safeText(suggestion.domain || suggestion.url, ""),
      kind: safeText(suggestion.kind, "Suggestion"),
      color: safeText(suggestion.color || suggestion.hue, domainColor(suggestion.url || suggestion.title)),
      action: () => sendCommand("navigate", { input: safeText(suggestion.url || suggestion.input, suggestion.title) }),
    }));
    const candidates = [...provided, ...tabSuggestions];
    const matched = fuzzyMatch(candidates, query, (suggestion) => `${suggestion.title} ${suggestion.url} ${suggestion.domain}`)
      .slice(0, query ? 6 : 7)
      .map((entry) => entry.item);

    if (query) {
      matched.unshift({
        id: "navigate-input",
        title: query,
        url: "Search or navigate",
        domain: query,
        kind: "Go",
        color: "var(--accent-primary)",
        action: () => sendCommand("navigate", { input: query }),
      });
    }
    return matched.slice(0, 7);
  }

  function renderSpotlight() {
    const suggestions = spotlightSuggestions();
    selectedResult = suggestions.length ? Math.min(selectedResult, suggestions.length - 1) : 0;
    const listId = "spotlight-results";
    const input = el("input", {
      id: "spotlight-input",
      className: "overlay-input",
      type: "text",
      value: queries.spotlight,
      placeholder: "Search or enter address",
      autoComplete: "off",
      autoCapitalize: "off",
      spellcheck: false,
      role: "combobox",
      "aria-label": "Search or enter address",
      "aria-controls": listId,
      "aria-expanded": "true",
      "aria-activedescendant": suggestions[selectedResult] ? `spotlight-result-${selectedResult}` : "",
      onInput: (event) => {
        queries.spotlight = event.currentTarget.value;
        if (event.isComposing) return;
        selectedResult = 0;
        refreshOverlayAndFocus("spotlight-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
      },
      onCompositionend: (event) => {
        queries.spotlight = event.currentTarget.value;
        selectedResult = 0;
        refreshOverlayAndFocus("spotlight-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
      },
      onKeydown: (event) => {
        if (event.isComposing || event.keyCode === 229) return;
        const currentSuggestions = spotlightSuggestions();
        if (event.key === "ArrowDown" && currentSuggestions.length) {
          event.preventDefault();
          selectedResult = (selectedResult + 1) % currentSuggestions.length;
          refreshOverlayAndFocus("spotlight-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
        } else if (event.key === "ArrowUp" && currentSuggestions.length) {
          event.preventDefault();
          selectedResult = (selectedResult - 1 + currentSuggestions.length) % currentSuggestions.length;
          refreshOverlayAndFocus("spotlight-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
        } else if (event.key === "Enter") {
          event.preventDefault();
          const selection = currentSuggestions[selectedResult];
          if (selection) selection.action();
          else if (queries.spotlight.trim()) sendCommand("navigate", { input: queries.spotlight.trim() });
        }
      },
    });

    const list = el("div", { id: listId, className: "result-list", role: "listbox", "aria-label": "Address suggestions" });
    if (!suggestions.length) {
      list.append(el("p", { className: "overlay-empty", text: "Start typing to search the web or enter an address." }));
    } else {
      suggestions.forEach((suggestion, index) => {
        list.append(el("button", {
          id: `spotlight-result-${index}`,
          className: "result-row",
          type: "button",
          role: "option",
          tabIndex: -1,
          "aria-selected": String(index === selectedResult),
          onMouseenter: () => { selectedResult = index; },
          onClick: suggestion.action,
        }, [
          makeFavicon(suggestion.title || suggestion.domain, suggestion.color),
          el("span", { className: "result-title", text: suggestion.title }),
          el("span", { className: "result-url", text: suggestion.url }),
          el("span", { className: "result-source", text: suggestion.kind }),
        ]));
      });
    }

    const panel = el("section", { className: "overlay-panel spotlight-panel", role: "dialog", "aria-modal": "true", "aria-label": "Search or enter address" }, [
      el("header", { className: "overlay-header" }, [icon("search"), input, el("span", { className: "keycap", text: "ESC" })]),
      list,
    ]);
    return overlayScaffold(panel, "Spotlight");
  }

  function commandEntries() {
    const commands = [
      { id: "new-tab", name: "New Tab", group: "Tabs", key: "Ctrl T" },
      { id: "close-tab", name: "Close Tab", group: "Tabs", key: "Ctrl W" },
      { id: "reopen-closed-tab", name: "Reopen Closed Tab", group: "Tabs", key: "Ctrl Shift T" },
      { id: "search-tabs", name: "Search Tabs", group: "Tabs", key: "Ctrl Tab" },
      { id: "toggle-sidebar", name: "Toggle Sidebar", group: "View", key: "Ctrl B" },
      { id: "toggle-auto-hide", name: "Toggle Auto-Hide Chrome", group: "View", key: "" },
      { id: "open-settings", name: "Open Settings", group: "Aether", key: "" },
      { id: "open-downloads", name: "Open Downloads", group: "Browser", key: "Ctrl J" },
      { id: "developer-tools", name: "Developer Tools", group: "Developer", key: "F12" },
      { id: "clear-history", name: "Clear History", group: "Privacy", key: "" },
      { id: "new-private-window", name: "New Private Window", group: "Privacy", key: "Ctrl Shift N" },
      { id: "switch-theme", name: "Switch Theme", group: "Appearance", key: "" },
    ];

    for (const workspace of state.workspaces) {
      commands.push({
        id: `switch-workspace:${workspace.id}`,
        name: `Switch to ${safeText(workspace.name, "Workspace")}`,
        group: "Workspaces",
        key: "",
      });
    }
    return commands;
  }

  function filteredCommands() {
    return fuzzyMatch(commandEntries(), queries.palette, (command) => `${command.name} ${command.group}`)
      .slice(0, 8)
      .map((entry) => entry.item);
  }

  function renderPalette() {
    const commands = filteredCommands();
    selectedResult = commands.length ? Math.min(selectedResult, commands.length - 1) : 0;
    const run = (command) => sendCommand("run-command", { id: command.id });
    const input = el("input", {
      id: "palette-input",
      className: "overlay-input",
      type: "text",
      value: queries.palette,
      placeholder: "Run a command",
      autoComplete: "off",
      spellcheck: false,
      role: "combobox",
      "aria-label": "Run a command",
      "aria-controls": "palette-results",
      "aria-expanded": "true",
      "aria-activedescendant": commands[selectedResult] ? `palette-result-${selectedResult}` : "",
      onInput: (event) => {
        queries.palette = event.currentTarget.value;
        if (event.isComposing) return;
        selectedResult = 0;
        refreshOverlayAndFocus("palette-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
      },
      onCompositionend: (event) => {
        queries.palette = event.currentTarget.value;
        selectedResult = 0;
        refreshOverlayAndFocus("palette-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
      },
      onKeydown: (event) => {
        if (event.isComposing || event.keyCode === 229) return;
        const currentCommands = filteredCommands();
        if (event.key === "ArrowDown" && currentCommands.length) {
          event.preventDefault();
          selectedResult = (selectedResult + 1) % currentCommands.length;
          refreshOverlayAndFocus("palette-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
        } else if (event.key === "ArrowUp" && currentCommands.length) {
          event.preventDefault();
          selectedResult = (selectedResult - 1 + currentCommands.length) % currentCommands.length;
          refreshOverlayAndFocus("palette-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
        } else if (event.key === "Enter" && currentCommands[selectedResult]) {
          event.preventDefault();
          run(currentCommands[selectedResult]);
        }
      },
    });

    const list = el("div", { id: "palette-results", className: "command-list", role: "listbox", "aria-label": "Commands" });
    if (!commands.length) {
      list.append(el("p", { className: "overlay-empty", text: "No command matches that." }));
    } else {
      commands.forEach((command, index) => {
        list.append(el("button", {
          id: `palette-result-${index}`,
          className: "command-row",
          type: "button",
          role: "option",
          tabIndex: -1,
          "aria-selected": String(index === selectedResult),
          onMouseenter: () => { selectedResult = index; },
          onClick: () => run(command),
        }, [
          el("span", { className: "command-name", text: command.name }),
          el("span", { className: "command-group", text: command.group }),
          command.key ? el("span", { className: "command-key", text: command.key }) : null,
        ]));
      });
    }

    const panel = el("section", { className: "overlay-panel palette-panel", role: "dialog", "aria-modal": "true", "aria-label": "Command palette" }, [
      el("header", { className: "overlay-header" }, [
        el("span", { className: "palette-prompt", text: ">", "aria-hidden": "true" }),
        input,
        el("span", { className: "keycap", text: "CTRL SHIFT P" }),
      ]),
      list,
    ]);
    return overlayScaffold(panel, "command palette");
  }

  function isSafePreview(value) {
    return typeof value === "string" && /^data:image\/(?:png|jpe?g|webp);base64,/i.test(value);
  }

  function renderTabOverview() {
    const workspaces = state.workspaces;
    if (!tabWorkspaceFilter || !workspaces.some((workspace) => workspace.id === tabWorkspaceFilter)) {
      tabWorkspaceFilter = state.activeWorkspaceId || (workspaces[0] && workspaces[0].id) || null;
    }
    const selectedWorkspace = workspaces.find((workspace) => workspace.id === tabWorkspaceFilter) || workspaces[0] || { id: null, tabs: [] };
    const sourceTabs = Array.isArray(selectedWorkspace.tabs) ? selectedWorkspace.tabs : [];
    const tabs = fuzzyMatch(sourceTabs, queries.tabs, (tab) => `${safeText(tab.title, "")} ${safeText(tab.domain || tab.url, "")}`)
      .map((entry) => entry.item);
    const input = el("input", {
      id: "tabs-input",
      className: "overlay-input",
      type: "search",
      value: queries.tabs,
      placeholder: "Search tabs",
      autoComplete: "off",
      spellcheck: false,
      "aria-label": "Search tabs",
      onInput: (event) => {
        queries.tabs = event.currentTarget.value;
        if (event.isComposing) return;
        refreshOverlayAndFocus("tabs-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
      },
      onCompositionend: (event) => {
        queries.tabs = event.currentTarget.value;
        refreshOverlayAndFocus("tabs-input", event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
      },
    });

    const workspaceFilters = el("div", { className: "workspace-filter-list", "aria-label": "Filter by workspace" });
    for (const workspace of workspaces) {
      const selected = workspace.id === selectedWorkspace.id;
      workspaceFilters.append(el("button", {
        className: "workspace-filter",
        type: "button",
        dataset: { focusKey: `workspace-filter:${workspace.id}` },
        "aria-pressed": String(selected),
        onClick: () => {
          tabWorkspaceFilter = workspace.id;
          queries.tabs = "";
          refreshOverlayAndFocus("tabs-input");
        },
      }, [
        el("span", { className: "workspace-chip-dot", style: { "--workspace-accent": safeText(workspace.accent, state.preferences.accent) }, "aria-hidden": "true" }),
        el("span", { text: safeText(workspace.name, "Workspace") }),
      ]));
    }

    const grid = el("div", { className: "tab-grid", role: "list", "aria-label": `${safeText(selectedWorkspace.name, "Workspace")} tabs` });
    if (!tabs.length && queries.tabs) {
      grid.append(el("p", { className: "overlay-empty", text: "No open tab matches that search." }));
    }
    for (const tab of tabs) {
      const isActive = Boolean(tab.active || (getActiveTab() && getActiveTab().id === tab.id));
      const hue = domainColor(tab.domain || tab.url);
      const preview = el("div", { className: `tab-preview${isSafePreview(tab.preview) ? "" : " preview-skeleton"}`, style: { "--tab-hue": hue } });
      if (isSafePreview(tab.preview)) preview.append(el("img", { className: "tab-preview-image", src: tab.preview, alt: "", draggable: false }));
      else preview.append(el("span", { "aria-hidden": "true" }));

      const activate = () => sendCommand("select-tab", { tabId: tab.id, workspaceId: selectedWorkspace.id });
      const card = el("article", {
        className: `tab-card${isActive ? " is-active" : ""}`,
        role: "listitem",
        tabIndex: 0,
        dataset: { focusKey: `tab-card:${tab.id}` },
        "aria-label": `${safeText(tab.title, "Untitled tab")}${isActive ? ", active tab" : ""}`,
        onClick: activate,
        onKeydown: (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            activate();
          }
        },
      }, [preview]);
      card.append(el("button", {
        className: "tab-close",
        type: "button",
        dataset: { focusKey: `tab-close:${tab.id}` },
        title: "Close tab",
        "aria-label": `Close ${safeText(tab.title, "tab")}`,
        onKeydown: (event) => event.stopPropagation(),
        onClick: (event) => {
          event.stopPropagation();
          sendCommand("close-tab", { tabId: tab.id, workspaceId: selectedWorkspace.id });
        },
      }, icon("close")));
      if (tab.audio) card.append(el("span", { className: "tab-audio", title: tab.muted ? "Muted" : "Playing audio" }, icon("volume")));
      card.append(el("footer", { className: "tab-card-footer" }, [
        makeFavicon(tab.title || tab.domain, hue),
        el("span", { className: "tab-card-copy" }, [
          el("span", { className: "tab-title", text: safeText(tab.title, "Untitled tab") }),
          el("span", { className: "tab-domain", text: safeText(tab.domain || tab.url, "New tab") }),
        ]),
      ]));
      grid.append(card);
    }
    grid.append(el("button", {
      className: "new-tab-card",
      type: "button",
      dataset: { focusKey: "new-tab-card" },
      onClick: () => sendCommand("new-tab"),
    }, [icon("plus"), el("span", { text: "New Tab" })]));

    const panel = el("section", { className: "overlay-panel tabs-panel", role: "dialog", "aria-modal": "true", "aria-label": "Tab overview" }, [
      el("header", { className: "overlay-header" }, [icon("search"), input, workspaceFilters]),
      grid,
    ]);
    return overlayScaffold(panel, "tab overview");
  }

  function renderOverlay() {
    const type = typeOfStateValue(state.overlay);
    if (type === "spotlight") return renderSpotlight();
    if (type === "palette" || type === "command-palette") return renderPalette();
    if (type === "tabs" || type === "tab-overview") return renderTabOverview();
    return null;
  }

  function syncAutoHideClass() {
    for (const cluster of surfaceRoot.querySelectorAll(".chrome-cluster")) {
      cluster.classList.toggle("is-auto-hidden", autoHidden);
    }
  }

  function recordPointerActivity(share) {
    lastPointerAt = Date.now();
    if (autoHidden) {
      autoHidden = false;
      syncAutoHideClass();
    }
    if (share && activityChannel) activityChannel.postMessage("pointer");
  }

  function render() {
    applyPreferences(state.preferences);
    let content = null;
    if (surface === "chrome") content = renderChrome();
    else if (surface === "sidebar") content = renderSidebar();
    else if (surface === "popover") content = renderPopover();
    else if (surface === "overlay") content = renderOverlay();

    surfaceRoot.replaceChildren();
    if (content) surfaceRoot.append(content);
    surfaceRoot.setAttribute("aria-busy", String(commandBusy));
    syncAutoHideClass();

    if (surface === "chrome") updateClock();
    if (surface === "popover" && content && focusPopoverOnRender) {
      focusPopoverOnRender = false;
      requestAnimationFrame(() => {
        window.focus();
        const target = surfaceRoot.querySelector("button:not([disabled]), [tabindex]:not([tabindex='-1'])") || content;
        target.focus({ preventScroll: true });
      });
    }
    if (surface === "overlay" && content) {
      const type = typeOfStateValue(state.overlay);
      const inputId = overlayInputId(type);
      requestAnimationFrame(() => {
        const input = document.getElementById(inputId);
        if (input) input.focus({ preventScroll: true });
      });
    }
  }

  function acceptState(nextState) {
    const previousType = typeOfStateValue(state.overlay);
    const previousPopoverType = typeOfStateValue(state.popover);
    state = normalizeState(nextState);
    const nextType = typeOfStateValue(state.overlay);
    const nextPopoverType = typeOfStateValue(state.popover);

    if (nextType !== previousType) {
      selectedResult = 0;
      if (nextType === "spotlight") queries.spotlight = "";
      else if (nextType === "palette" || nextType === "command-palette") queries.palette = "";
      else if (nextType === "tabs" || nextType === "tab-overview") {
        queries.tabs = "";
        tabWorkspaceFilter = state.activeWorkspaceId || null;
      }
    }
    if (surface === "popover" && nextPopoverType && nextPopoverType !== previousPopoverType) {
      focusPopoverOnRender = true;
    }
    lastOverlayType = nextType;
    autoHidden = false;
    lastPointerAt = Date.now();
    const canRefreshOpenOverlay = surface === "overlay"
      && Boolean(nextType)
      && nextType === previousType
      && Boolean(surfaceRoot.firstElementChild);
    if (canRefreshOpenOverlay) {
      applyPreferences(state.preferences);
      const inputId = overlayInputId(nextType);
      const activeInput = inputId && document.getElementById(inputId);
      refreshOverlayAndFocus(
        inputId,
        activeInput && activeInput.selectionStart,
        activeInput && activeInput.selectionEnd,
        { focusInput: false },
      );
    } else {
      render();
    }
  }

  function handleGlobalShortcut(event) {
    recordPointerActivity(true);
    if (event.defaultPrevented) return;
    const key = event.key.toLocaleLowerCase();
    const ctrl = event.ctrlKey || event.metaKey;

    if (event.key === "Tab" && surface === "overlay" && typeOfStateValue(state.overlay)) {
      const focusable = [...surfaceRoot.querySelectorAll("button:not([disabled]):not([tabindex='-1']), input:not([disabled]):not([tabindex='-1']), [tabindex]:not([tabindex='-1'])")]
        .filter((node) => !node.hidden && node.getClientRects().length > 0);
      if (focusable.length) {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    if (event.key === "Escape") {
      if (typeOfStateValue(state.overlay)) {
        event.preventDefault();
        openOverlay(null);
      } else if (typeOfStateValue(state.popover)) {
        event.preventDefault();
        openPopover(null);
      }
      return;
    }

    if (ctrl && !event.altKey && key === "l") {
      event.preventDefault();
      sendCommand("focus-address");
    } else if (ctrl && event.shiftKey && key === "p") {
      event.preventDefault();
      openOverlay("palette");
    } else if (ctrl && !event.shiftKey && key === "tab") {
      event.preventDefault();
      openOverlay("tabs");
    } else if (ctrl && !event.shiftKey && key === "b") {
      event.preventDefault();
      sendCommand("toggle-sidebar");
    } else if (ctrl && !event.shiftKey && key === "j") {
      event.preventDefault();
      openPopover("downloads");
    } else if (ctrl && !event.shiftKey && key === "t") {
      event.preventDefault();
      sendCommand("new-tab");
    } else if (ctrl && event.shiftKey && key === "t") {
      event.preventDefault();
      sendCommand("run-command", { id: "reopen-closed-tab" });
    } else if (ctrl && !event.shiftKey && key === "w") {
      event.preventDefault();
      sendCommand("close-tab");
    } else if (ctrl && !event.shiftKey && /^[1-9]$/.test(key)) {
      const workspace = state.workspaces[Number(key) - 1];
      if (workspace) {
        event.preventDefault();
        sendCommand("switch-workspace", { workspaceId: workspace.id });
      }
    } else if (event.key === "F11") {
      event.preventDefault();
      sendCommand("window-action", { action: "toggle-fullscreen" });
    } else if (event.key === "F12") {
      event.preventDefault();
      sendCommand("run-command", { id: "developer-tools" });
    }
  }

  window.addEventListener("keydown", handleGlobalShortcut);
  window.addEventListener("pointermove", () => recordPointerActivity(true), { passive: true });
  window.addEventListener("focus", () => {
    recordPointerActivity(true);
  });
  window.addEventListener("focusin", () => recordPointerActivity(true));
  if (activityChannel) activityChannel.addEventListener("message", () => recordPointerActivity(false));

  setInterval(() => {
    if (!CHROME_SURFACES.has(surface)) return;
    const autoHideDelay = clamp(state.preferences.autoHideDelay, 800, 10000, 2000);
    const keyboardFocusInside = document.hasFocus() && surfaceRoot.contains(document.activeElement);
    const shouldHide = Boolean(
      state.preferences.autoHide
      && !typeOfStateValue(state.overlay)
      && !typeOfStateValue(state.popover)
      && !keyboardFocusInside
      && Date.now() - lastPointerAt >= autoHideDelay
    );
    if (shouldHide !== autoHidden) {
      autoHidden = shouldHide;
      syncAutoHideClass();
    }
  }, 400);

  if (surface === "chrome") setInterval(updateClock, 1000);

  async function initialize() {
    try {
      if (bridge && typeof bridge.getState === "function") {
        acceptState(await Promise.resolve(bridge.getState()));
      } else {
        acceptState(DEFAULT_STATE);
      }

      if (bridge && typeof bridge.onState === "function") {
        bridge.onState((nextState) => acceptState(nextState));
      }
    } catch (error) {
      acceptState(DEFAULT_STATE);
      announce(error && error.message ? error.message : "Browser state could not be loaded.");
    } finally {
      surfaceRoot.setAttribute("aria-busy", "false");
    }
  }

  initialize();
})();
