(function startSettings() {
  "use strict";

  const { applyPreferences, clamp, el, icon, safeText } = globalThis.AetherCommon;
  const root = document.getElementById("settings-root");
  const statusRegion = document.getElementById("settings-status");
  const bridge = globalThis.aetherPage;

  const DEFAULT_PREFERENCES = Object.freeze({
    theme: "dark",
    accent: "#8fe5d2",
    transparency: 0.88,
    blur: 20,
    radius: 22,
    animations: true,
    autoHide: false,
    sound: false,
    volume: 0.4,
    searchEngine: "duckduckgo",
    privacy: Object.freeze({
      blockTrackers: true,
      blockThirdPartyCookies: true,
      stripTrackingParams: true,
      doNotTrack: true,
      globalPrivacyControl: true,
      httpsOnly: true,
      clearOnExit: true,
    }),
  });

  const NAVIGATION = Object.freeze([
    { id: "general", label: "General", icon: "settings" },
    { id: "appearance", label: "Appearance", icon: "palette" },
    { id: "tabs", label: "Tabs", icon: "tabs" },
    { id: "privacy", label: "Privacy", icon: "shield" },
    { id: "search", label: "Search", icon: "search" },
    { id: "downloads", label: "Downloads", icon: "download" },
    { id: "extensions", label: "Extensions", icon: "puzzle" },
    { id: "shortcuts", label: "Shortcuts", icon: "globe" },
    { id: "advanced", label: "Advanced", icon: "settings" },
    { id: "about", label: "About", icon: "info" },
  ]);

  const requestedSection = new URLSearchParams(location.search).get("section");
  let state = { preferences: { ...DEFAULT_PREFERENCES, privacy: { ...DEFAULT_PREFERENCES.privacy } }, extensions: [] };
  let activeSection = NAVIGATION.some((item) => item.id === requestedSection) ? requestedSection : "appearance";
  let confirmClear = false;
  let clearResetTimer = null;
  let pendingFocusKey = null;

  function announce(message) {
    statusRegion.textContent = "";
    requestAnimationFrame(() => { statusRegion.textContent = String(message || ""); });
  }

  function normalizeState(value) {
    const source = value && typeof value === "object" ? value : {};
    const preferencesSource = source.preferences && typeof source.preferences === "object" ? source.preferences : source;
    return {
      ...source,
      preferences: {
        ...DEFAULT_PREFERENCES,
        ...preferencesSource,
        privacy: { ...DEFAULT_PREFERENCES.privacy, ...(preferencesSource.privacy || {}) },
      },
      extensions: Array.isArray(source.extensions) ? source.extensions : [],
    };
  }

  function readPreference(path) {
    return path.split(".").reduce((current, key) => current && current[key], state.preferences);
  }

  function writePreference(path, value) {
    const parts = path.split(".");
    let target = state.preferences;
    for (let index = 0; index < parts.length - 1; index += 1) {
      const part = parts[index];
      if (!target[part] || typeof target[part] !== "object") target[part] = {};
      target = target[part];
    }
    target[parts[parts.length - 1]] = value;
  }

  async function persistPreference(path, value, rerender) {
    const previous = readPreference(path);
    writePreference(path, value);
    applyPreferences(state.preferences);
    if (rerender !== false) render();

    if (!bridge || typeof bridge.updatePreference !== "function") {
      announce("Settings changes are available when Aether is running.");
      return;
    }

    try {
      const result = await Promise.resolve(bridge.updatePreference(path, value));
      if (result && typeof result === "object") {
        state = normalizeState(result.preferences ? result : { ...state, preferences: result });
        applyPreferences(state.preferences);
        if (rerender !== false) render();
      }
      announce("Setting saved.");
    } catch (error) {
      writePreference(path, previous);
      applyPreferences(state.preferences);
      render();
      announce(error && error.message ? error.message : "That setting could not be saved.");
    }
  }

  function sectionHeader(title, description) {
    return el("header", { className: "settings-section-header" }, [
      el("h2", { text: title }),
      description ? el("p", { text: description }) : null,
    ]);
  }

  function settingsSection(title, description, content) {
    return el("section", { className: "settings-section" }, [sectionHeader(title, description), content]);
  }

  function toggleRow(path, name, description) {
    const enabled = Boolean(readPreference(path));
    return el("button", {
      className: "setting-row",
      type: "button",
      role: "switch",
      dataset: { focusKey: `preference:${path}` },
      "aria-checked": String(enabled),
      onClick: () => persistPreference(path, !enabled),
    }, [
      el("span", { className: "setting-copy" }, [
        el("span", { className: "setting-name", text: name }),
        el("span", { className: "setting-description", text: description }),
      ]),
      el("span", { className: "toggle-switch", "aria-hidden": "true" }),
    ]);
  }

  function toggleList(definitions) {
    const list = el("div", { className: "settings-list" });
    for (const definition of definitions) list.append(toggleRow(definition.path, definition.name, definition.description));
    return list;
  }

  function sliderRow(config) {
    const source = Number(readPreference(config.path));
    const stored = Number.isFinite(source) ? source : config.defaultValue;
    const displayValue = config.toDisplay ? config.toDisplay(stored) : stored;
    const numericDisplay = Number(displayValue);
    const progress = ((numericDisplay - config.min) / (config.max - config.min)) * 100;
    const valueNode = el("output", { className: "slider-value", text: config.format(numericDisplay) });
    const input = el("input", {
      className: "settings-slider",
      type: "range",
      min: String(config.min),
      max: String(config.max),
      step: String(config.step),
      value: String(numericDisplay),
      "aria-label": config.label,
      dataset: { focusKey: `preference:${config.path}` },
      style: { "--range-progress": `${clamp(progress, 0, 100, 0)}%` },
      onInput: (event) => {
        const value = Number(event.currentTarget.value);
        const nextStored = config.fromDisplay ? config.fromDisplay(value) : value;
        writePreference(config.path, nextStored);
        applyPreferences(state.preferences);
        valueNode.textContent = config.format(value);
        const nextProgress = ((value - config.min) / (config.max - config.min)) * 100;
        event.currentTarget.style.setProperty("--range-progress", `${nextProgress}%`);
      },
      onChange: (event) => {
        const value = Number(event.currentTarget.value);
        persistPreference(config.path, config.fromDisplay ? config.fromDisplay(value) : value, false);
      },
    });
    return el("div", { className: "slider-row" }, [
      el("div", { className: "slider-label-line" }, [
        el("label", { className: "slider-label", text: config.label }),
        valueNode,
      ]),
      input,
    ]);
  }

  function renderGeneral() {
    const content = el("div");
    content.append(settingsSection("Interface behaviour", "Choose how Aether's controls behave around the page.", toggleList([
      { path: "autoHide", name: "Automatically hide browser controls", description: "Hide floating controls after two seconds of inactivity." },
      { path: "animations", name: "Interface animations", description: "Use short transitions for panels and overlays." },
      { path: "sound", name: "Button and menu sounds", description: "Play locally synthesised feedback for Aether buttons and menus." },
    ])));
    const sliders = el("div", { className: "slider-list" }, sliderRow({
      path: "volume", label: "Button and menu volume", min: 0, max: 100, step: 1, defaultValue: 0.4,
      toDisplay: (value) => Math.round(value * 100), fromDisplay: (value) => value / 100, format: (value) => `${Math.round(value)}%`,
    }));
    content.append(settingsSection("Sound", "Optional button and menu feedback is synthesised locally. Set the volume to 0% to mute it completely.", sliders));
    return content;
  }

  function renderAppearance() {
    const content = el("div");
    const currentTheme = safeText(state.preferences.theme, "dark");
    const themes = el("div", { className: "choice-grid", role: "group", "aria-label": "Theme" });
    for (const option of [
      { value: "dark", label: "Dark" },
      { value: "light", label: "Light" },
      { value: "automatic", label: "Automatic" },
    ]) {
      const checked = option.value === "automatic" ? !["dark", "light"].includes(currentTheme) : currentTheme === option.value;
      themes.append(el("button", {
        className: "theme-choice",
        type: "button",
        dataset: { focusKey: `preference:theme:${option.value}` },
        "aria-pressed": String(checked),
        onClick: () => persistPreference("theme", option.value),
      }, [el("span", { className: "radio-ring", "aria-hidden": "true" }), el("span", { className: "choice-label", text: option.label })]));
    }
    content.append(settingsSection("Theme", "Match Aether to your environment or follow the system theme.", themes));

    const accents = el("div", { className: "accent-grid", role: "group", "aria-label": "Accent colour" });
    for (const option of [
      { value: "#8fe5d2", label: "Mint" },
      { value: "#8fb8e5", label: "Blue" },
      { value: "#c6a8f0", label: "Violet" },
      { value: "#e5b478", label: "Amber" },
    ]) {
      const checked = safeText(state.preferences.accent, "#8fe5d2").toLocaleLowerCase() === option.value;
      accents.append(el("button", {
        className: "accent-choice",
        type: "button",
        dataset: { focusKey: `preference:accent:${option.value}` },
        "aria-pressed": String(checked),
        onClick: () => persistPreference("accent", option.value),
      }, [
        el("span", { className: "accent-swatch", style: { "--swatch": option.value }, "aria-hidden": "true" }),
        el("span", { className: "choice-label", text: option.label }),
      ]));
    }
    content.append(settingsSection("Accent", "Accent colour is reserved for status, progress and active controls.", accents));

    const sliders = el("div", { className: "slider-list" }, [
      sliderRow({
        path: "transparency", label: "Transparency", min: 50, max: 100, step: 1, defaultValue: 0.88,
        toDisplay: (value) => Math.round(value * 100), fromDisplay: (value) => value / 100, format: (value) => `${Math.round(value)}%`,
      }),
      sliderRow({ path: "blur", label: "Background blur", min: 0, max: 40, step: 1, defaultValue: 20, format: (value) => `${Math.round(value)} px` }),
      sliderRow({ path: "radius", label: "Corner radius", min: 0, max: 34, step: 1, defaultValue: 22, format: (value) => `${Math.round(value)} px` }),
    ]);
    content.append(settingsSection("Floating surfaces", "Changes repaint all browser controls immediately.", sliders));
    return content;
  }

  function renderPrivacy() {
    const content = el("div");
    content.append(el("div", { className: "privacy-summary" }, [
      icon("shield"),
      el("div", {}, [
        el("strong", { text: "Privacy by default" }),
        el("span", { text: "Aether requires no account and sends no browsing telemetry. Bundled extensions retain local settings and may fetch filter or update metadata from their vendors." }),
      ]),
    ]));

    content.append(settingsSection("Aether navigation protection", "AdGuard and Privacy Badger manage request blocking from the Extensions page. These controls cover Aether's own address handling.", toggleList([
      { path: "privacy.stripTrackingParams", name: "Strip tracking parameters", description: "Remove common campaign and click identifiers from navigations." },
      { path: "privacy.httpsOnly", name: "HTTPS-only mode", description: "Upgrade ordinary public HTTP addresses before navigation." },
      { path: "privacy.clearOnExit", name: "Purge website data on exit", description: "Wipe cookies, cache, permissions and website storage. Built-in extension settings are preserved." },
    ])));

    const clearButton = el("button", {
      className: `danger-button${confirmClear ? " is-confirming" : ""}`,
      type: "button",
      dataset: { focusKey: "action:clear-data" },
      onClick: async () => {
        if (!confirmClear) {
          confirmClear = true;
          render();
          clearTimeout(clearResetTimer);
          clearResetTimer = setTimeout(() => {
            confirmClear = false;
            render();
          }, 8000);
          return;
        }
        clearTimeout(clearResetTimer);
        confirmClear = false;
        if (!bridge || typeof bridge.clearData !== "function") {
          announce("Data clearing is available when Aether is running.");
          render();
          return;
        }
        try {
          root.setAttribute("aria-busy", "true");
          await Promise.resolve(bridge.clearData());
          announce("Local browsing data cleared.");
        } catch (error) {
          announce(error && error.message ? error.message : "Browsing data could not be cleared.");
        } finally {
          root.setAttribute("aria-busy", "false");
          render();
        }
      },
    }, confirmClear ? "Confirm clearing local data" : "Clear local browsing data");
    content.append(settingsSection("Local data", "Remove cookies, cache, permissions and other site data stored by this Aether profile. This cannot be undone.", clearButton));
    return content;
  }

  function infoPage(paragraphs) {
    const card = el("div", { className: "info-card" });
    paragraphs.forEach((paragraph, index) => {
      card.append(el("p", { text: paragraph, style: { margin: index ? "14px 0 0" : "0" } }));
    });
    return card;
  }

  function renderShortcuts() {
    const list = el("ul", { className: "shortcut-list" });
    for (const [label, shortcut] of [
      ["Search or enter address", "Ctrl L"], ["New tab", "Ctrl T"], ["Close tab", "Ctrl W"],
      ["Reopen closed tab", "Ctrl Shift T"], ["Tab overview", "Ctrl Tab"], ["Command palette", "Ctrl Shift P"],
      ["Sidebar", "Ctrl B"], ["Downloads", "Ctrl J"], ["Developer tools", "F12"],
    ]) {
      list.append(el("li", { className: "shortcut-row" }, [el("span", { text: label }), el("span", { className: "keycap", text: shortcut })]));
    }
    return list;
  }

  function renderSearch() {
    const content = el("div");
    const choices = el("div", { className: "choice-grid", role: "group", "aria-label": "Search engine" });
    for (const option of [
      { value: "duckduckgo", label: "DuckDuckGo" },
      { value: "startpage", label: "Startpage" },
      { value: "brave", label: "Brave Search" },
    ]) {
      const checked = state.preferences.searchEngine === option.value;
      choices.append(el("button", {
        className: "theme-choice",
        type: "button",
        dataset: { focusKey: `preference:searchEngine:${option.value}` },
        "aria-pressed": String(checked),
        onClick: () => persistPreference("searchEngine", option.value),
      }, [el("span", { className: "radio-ring", "aria-hidden": "true" }), el("span", { className: "choice-label", text: option.label })]));
    }
    content.append(settingsSection("Search engine", "Used only after you submit a search. Aether does not fetch remote query suggestions.", choices));
    content.append(settingsSection("Local suggestions", "Spotlight matches open tabs locally before any navigation occurs.", infoPage([
      "Typing in Spotlight stays within the browser UI. The selected query leaves the device only when you press Enter or choose a result.",
    ])));
    return content;
  }

  function renderExtensions() {
    const content = el("div");
    const list = el("div", { className: "settings-extension-list" });
    const statusLabels = {
      active: "Active",
      loading: "Starting",
      pending: "Waiting",
      unavailable: "Private mode unavailable",
      error: "Load error",
    };

    for (const extension of state.extensions) {
      const active = extension.status === "active";
      list.append(el("button", {
        className: `settings-extension-card is-${safeText(extension.status, "unavailable")}`,
        type: "button",
        disabled: !active,
        dataset: { focusKey: `extension:${safeText(extension.key)}` },
        title: active ? `Open ${safeText(extension.name, "extension")} controls` : safeText(extension.detail, "Unavailable"),
        onClick: async () => {
          if (!bridge || typeof bridge.openExtension !== "function") return;
          try {
            await Promise.resolve(bridge.openExtension(extension.key));
          } catch (error) {
            announce(error && error.message ? error.message : "The extension controls could not be opened.");
          }
        },
      }, [
        el("span", { className: "extension-monogram", text: safeText(extension.name, "E").slice(0, 1).toUpperCase(), "aria-hidden": "true" }),
        el("span", { className: "settings-extension-copy" }, [
          el("strong", { text: safeText(extension.name, "Bundled extension") }),
          el("span", { text: safeText(extension.description, extension.detail || "Bundled with Aether.") }),
          el("span", { className: "settings-extension-version", text: `Version ${safeText(extension.version, "unknown")}` }),
        ]),
        el("span", { className: "extension-status", text: statusLabels[extension.status] || "Unavailable" }),
      ]));
    }

    if (!state.extensions.length) list.append(infoPage(["Extension status is still loading."]));
    content.append(settingsSection(
      "Built-in extensions",
      "AdGuard, Privacy Badger and Dark Reader are verified local bundles and start automatically in normal windows.",
      list,
    ));
    content.append(settingsSection(
      "Private windows",
      "Private sessions remain memory-only. Electron cannot load Chromium extensions without persistent storage, so the built-ins stay disabled there.",
      infoPage(["Extension settings are retained separately when website data is cleared. Website cookies, cache and storage are still removed."]),
    ));
    return content;
  }

  function renderStaticSection(id) {
    if (id === "tabs") return infoPage([
      "Each workspace owns its own tabs. Use the tab overview to search, switch and close tabs without keeping a permanent tab strip on screen.",
      "Aether keeps the active tab visible as a mint pill in the navigation island.",
    ]);
    if (id === "downloads") return infoPage([
      "Download progress is shown from the browser's local download manager. Aether does not upload filenames or download history.",
    ]);
    if (id === "advanced") return infoPage([
      "Aether uses strict renderer isolation and a narrow command bridge. Web pages cannot call privileged browser commands directly.",
      "Developer tools remain available with F12 for inspecting pages and diagnosing browser behaviour.",
    ]);
    if (id === "about") return infoPage([
      `Aether ${safeText(state.version, "development build")}`,
      "A privacy-first floating browser interface. No interface asset is loaded from a CDN or remote analytics service.",
    ]);
    return infoPage(["This section will use the browser's native capability while keeping the floating Aether interface."]);
  }

  const PAGE_COPY = Object.freeze({
    general: ["General", "Control Aether's everyday interface behaviour."],
    appearance: ["Appearance", "Shape the floating interface without changing how pages render."],
    tabs: ["Tabs", "Manage tabs and workspace behaviour."],
    privacy: ["Privacy", "Keep tracking protection explicit, understandable and under your control."],
    search: ["Search", "Choose how addresses and search queries are handled."],
    downloads: ["Downloads", "Manage local download behaviour and visibility."],
    extensions: ["Extensions", "Review extensions and their access."],
    shortcuts: ["Shortcuts", "Keyboard access to every core Aether action."],
    advanced: ["Advanced", "Security, diagnostics and browser internals."],
    about: ["About Aether", "Build information and privacy commitments."],
  });

  function renderPageContent() {
    if (activeSection === "general") return renderGeneral();
    if (activeSection === "appearance") return renderAppearance();
    if (activeSection === "privacy") return renderPrivacy();
    if (activeSection === "search") return renderSearch();
    if (activeSection === "extensions") return renderExtensions();
    if (activeSection === "shortcuts") return renderShortcuts();
    return renderStaticSection(activeSection);
  }

  function render() {
    const activeFocusKey = document.activeElement && document.activeElement.dataset
      ? document.activeElement.dataset.focusKey || pendingFocusKey
      : pendingFocusKey;
    if (activeFocusKey) pendingFocusKey = activeFocusKey;
    applyPreferences(state.preferences);
    const nav = el("nav", { className: "settings-nav", "aria-label": "Settings sections" });
    for (const item of NAVIGATION) {
      nav.append(el("button", {
        className: "settings-nav-button",
        type: "button",
        dataset: { focusKey: `nav:${item.id}` },
        "aria-current": item.id === activeSection ? "page" : null,
        onClick: () => {
          activeSection = item.id;
          confirmClear = false;
          const url = new URL(location.href);
          url.searchParams.set("section", activeSection);
          history.replaceState(null, "", url.href);
          render();
          window.scrollTo({ top: 0, behavior: state.preferences.animations === false ? "auto" : "smooth" });
        },
      }, [icon(item.icon), el("span", { className: "settings-nav-label", text: item.label })]));
    }

    const copy = PAGE_COPY[activeSection] || PAGE_COPY.general;
    const pane = el("section", { className: "settings-pane", "aria-labelledby": "settings-page-title" },
      el("div", { className: "settings-content" }, [
        el("header", { className: "settings-page-header" }, [
          el("h1", { id: "settings-page-title", text: copy[0] }),
          el("p", { text: copy[1] }),
        ]),
        renderPageContent(),
      ]));
    const layout = el("div", { className: "settings-layout" }, [
      el("aside", { className: "settings-rail" }, [el("p", { className: "settings-brand", text: "Settings" }), nav]),
      pane,
    ]);
    root.replaceChildren(layout);
    root.setAttribute("aria-busy", "false");
    if (pendingFocusKey) {
      requestAnimationFrame(() => {
        const focusKey = pendingFocusKey;
        const target = [...root.querySelectorAll("[data-focus-key]")].find((element) => element.dataset.focusKey === focusKey);
        if (target) target.focus({ preventScroll: true });
        pendingFocusKey = null;
      });
    }
  }

  Promise.resolve(bridge && typeof bridge.getState === "function" ? bridge.getState() : {})
    .then((value) => {
      state = normalizeState(value);
      render();
    })
    .catch((error) => {
      state = normalizeState({});
      render();
      announce(error && error.message ? error.message : "Settings could not be loaded.");
    });
})();
