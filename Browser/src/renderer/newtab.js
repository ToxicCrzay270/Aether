(function startNewTab() {
  "use strict";

  const { applyPreferences, domainColor, el, icon, initialFrom, safeText } = globalThis.AetherCommon;
  const root = document.getElementById("newtab-root");
  const status = document.getElementById("newtab-status");
  const bridge = globalThis.aetherPage;
  let focusAddressWhenReady = false;

  const DEFAULT_FAVORITES = Object.freeze([
    { title: "DuckDuckGo", url: "https://duckduckgo.com/", color: "#8fe5d2" },
    { title: "Wikipedia", url: "https://www.wikipedia.org/", color: "#8fb8e5" },
    { title: "Proton Mail", url: "https://mail.proton.me/", color: "#c6a8f0" },
    { title: "GitHub", url: "https://github.com/", color: "#94a5a1" },
    { title: "MDN", url: "https://developer.mozilla.org/", color: "#e5b478" },
    { title: "Settings", url: "aether://settings/", color: "#b8f1e5" },
  ]);

  function announce(message) {
    status.textContent = "";
    requestAnimationFrame(() => { status.textContent = String(message || ""); });
  }

  async function invoke(method, ...args) {
    if (!bridge || typeof bridge[method] !== "function") {
      announce("This action is available when Aether is running.");
      return;
    }
    try {
      await Promise.resolve(bridge[method](...args));
    } catch (error) {
      announce(error && error.message ? error.message : "Aether could not complete that action.");
    }
  }

  function focusAddressInput() {
    const input = document.getElementById("newtab-search-input");
    if (!input) {
      focusAddressWhenReady = true;
      return;
    }
    focusAddressWhenReady = false;
    input.focus({ preventScroll: true });
    input.select();
  }

  function render(state) {
    const pageState = state && typeof state === "object" ? state : {};
    applyPreferences(pageState.preferences || {});
    const suppliedFavorites = Array.isArray(pageState.favorites) ? pageState.favorites : [];
    const favorites = (suppliedFavorites.length ? suppliedFavorites : DEFAULT_FAVORITES).slice(0, 12);

    const grid = el("nav", { className: "favorite-grid", "aria-label": "Favorite sites" });
    for (const favorite of favorites) {
      const title = safeText(favorite.title, "Favorite");
      const url = safeText(favorite.url, "");
      const color = safeText(favorite.color, domainColor(url || title));
      grid.append(el("button", {
        className: "favorite-tile",
        type: "button",
        title: url,
        onClick: () => url && invoke("openUrl", url),
      }, [
        el("span", { className: "favorite-icon", text: initialFrom(title), style: { "--favorite-color": color }, "aria-hidden": "true" }),
        el("span", { className: "favorite-label", text: title }),
      ]));
    }

    const searchInput = el("input", {
      id: "newtab-search-input",
      className: "newtab-search-input",
      type: "text",
      placeholder: "Search or enter address",
      autoComplete: "off",
      autoCapitalize: "off",
      spellcheck: false,
      enterKeyHint: "go",
      "aria-label": "Search or enter address",
      "aria-keyshortcuts": "Control+L",
    });
    const search = el("form", {
      className: "newtab-search",
      role: "search",
      "aria-label": "Web search and address entry",
      onClick: () => searchInput.focus({ preventScroll: true }),
      onSubmit: (event) => {
        event.preventDefault();
        const input = searchInput.value.trim();
        if (input) invoke("openUrl", input);
      },
    }, [
      icon("search"),
      searchInput,
      el("span", { className: "keycap", text: "CTRL L", "aria-hidden": "true" }),
    ]);

    const privateMode = Boolean(pageState.privateMode);
    const privacyPreferences = pageState.preferences && pageState.preferences.privacy || {};
    const protectionEnabled = Object.values(privacyPreferences).some((value) => value === true);
    const page = el("section", { className: "newtab-page", "aria-label": "Aether new tab" }, [
      el("div", { className: "wallpaper-haze", "aria-hidden": "true" }),
      el("div", { className: "wallpaper-horizon", "aria-hidden": "true" }),
      el("div", { className: "wallpaper-vignette", "aria-hidden": "true" }),
      el("div", { className: "newtab-content" }, [
        el("p", { className: "newtab-eyebrow", text: "Search the web" }),
        search,
        grid,
      ]),
      el("div", { className: "privacy-badge" }, [
        icon(privateMode ? "eyeOff" : protectionEnabled ? "shield" : "info"),
        el("span", { text: privateMode ? "Private in-memory session" : protectionEnabled ? "Tracking protection active" : "Privacy protections are disabled" }),
      ]),
    ]);
    root.replaceChildren(page);
    root.setAttribute("aria-busy", "false");
    if (focusAddressWhenReady) requestAnimationFrame(focusAddressInput);
  }

  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLocaleLowerCase() === "l") {
      event.preventDefault();
      focusAddressInput();
    }
  });

  if (bridge && typeof bridge.onFocusAddress === "function") {
    bridge.onFocusAddress(focusAddressInput);
  }

  Promise.resolve(bridge && typeof bridge.getState === "function" ? bridge.getState() : {})
    .then(render)
    .catch((error) => {
      render({});
      announce(error && error.message ? error.message : "New tab preferences could not be loaded.");
    });
})();
