(function attachAetherCommon(root) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  let appliedPreferences = null;
  let audioGraph = null;
  const ICONS = Object.freeze({
    arrowLeft: [["path", { d: "m12 4-6 6 6 6" }], ["path", { d: "M6 10h10" }]],
    arrowRight: [["path", { d: "m8 4 6 6-6 6" }], ["path", { d: "M4 10h10" }]],
    reload: [["path", { d: "M15.6 7.2A6 6 0 1 0 16 12" }], ["path", { d: "M15.5 3.8v3.8h-3.8" }]],
    search: [["circle", { cx: "8.8", cy: "8.8", r: "5.3" }], ["path", { d: "m12.7 12.7 4.1 4.1" }]],
    sidebar: [["rect", { x: "3", y: "3.5", width: "14", height: "13", rx: "2.5" }], ["path", { d: "M7.5 3.5v13" }]],
    plus: [["path", { d: "M10 4.3v11.4M4.3 10h11.4" }]],
    puzzle: [["path", { d: "M7.7 3.5h2.1a2.3 2.3 0 1 1 4.1 1.4v2.8h2.6v2.1a2.3 2.3 0 1 1-1.4 4.1h-2.8v2.6h-2.1a2.3 2.3 0 1 0-4.1-1.4v-2.8H3.5V9.8a2.3 2.3 0 1 0 1.4-4.1h2.8Z" }]],
    shield: [["path", { d: "M10 2.8 16 5v4.4c0 3.7-2.4 6.3-6 7.8-3.6-1.5-6-4.1-6-7.8V5l6-2.2Z" }], ["path", { d: "m7.2 10 1.8 1.8 3.8-4" }]],
    download: [["path", { d: "M10 3v9.5" }], ["path", { d: "m6.5 9.2 3.5 3.5 3.5-3.5" }], ["path", { d: "M4 16.5h12" }]],
    volume: [["path", { d: "M10.2 4.1 6.5 7.3H3.4v5.4h3.1l3.7 3.2Z" }], ["path", { d: "M13.2 7.1a4.1 4.1 0 0 1 0 5.8" }]],
    menu: [["path", { d: "M4 5.5h12M4 10h12M4 14.5h12" }]],
    minimize: [["path", { d: "M5 13.5h10" }]],
    maximize: [["rect", { x: "5", y: "5", width: "10", height: "10", rx: "1" }]],
    restore: [["rect", { x: "6.7", y: "4", width: "9", height: "9", rx: "1" }], ["path", { d: "M13.3 13v2.8H4.2V6.7H7" }]],
    close: [["path", { d: "m5.4 5.4 9.2 9.2M14.6 5.4l-9.2 9.2" }]],
    chevronRight: [["path", { d: "m8 5 5 5-5 5" }]],
    external: [["path", { d: "M11 4h5v5M16 4l-7 7" }], ["path", { d: "M14 11v4.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5v-9a.5.5 0 0 1 .5-.5H9" }]],
    trash: [["path", { d: "M4.5 6h11M8 3.5h4M6.2 6l.7 10h6.2l.7-10M8.4 9v4.5M11.6 9v4.5" }]],
    settings: [["circle", { cx: "10", cy: "10", r: "2.6" }], ["path", { d: "M16.2 11.4v-2.8l-2-.5-.5-1.1 1-1.8-2-2-1.8 1L9.7 3h-2.8l-.5 2-1.1.5-1.8-1-2 2 1 1.8L2 9.5v2.8l2 .5.5 1.1-1 1.8 2 2 1.8-1 1.2.5h2.8l.5-2 1.1-.5 1.8 1 2-2-1-1.8Z" }]],
    lock: [["rect", { x: "4.2", y: "8.5", width: "11.6", height: "8", rx: "2" }], ["path", { d: "M6.8 8.5V6.4a3.2 3.2 0 0 1 6.4 0v2.1" }]],
    globe: [["circle", { cx: "10", cy: "10", r: "7" }], ["path", { d: "M3 10h14M10 3a10.5 10.5 0 0 1 0 14M10 3a10.5 10.5 0 0 0 0 14" }]],
    check: [["path", { d: "m4.8 10.3 3.2 3.2 7.2-7.2" }]],
    eyeOff: [["path", { d: "m3 3 14 14M8.1 5.3A8.8 8.8 0 0 1 10 5c4.4 0 7 5 7 5a12.4 12.4 0 0 1-2 2.7M6.1 6.1C4.1 7.3 3 10 3 10s2.6 5 7 5c.7 0 1.4-.1 2-.3M8.1 8.1A2.7 2.7 0 0 0 12 12" }]],
    palette: [["circle", { cx: "10", cy: "10", r: "7" }], ["circle", { cx: "7", cy: "8", r: ".6" }], ["circle", { cx: "10", cy: "6.5", r: ".6" }], ["circle", { cx: "13", cy: "8", r: ".6" }], ["path", { d: "M14 12.5c0 1-1 1.5-2 1.1l-1-.4c-1.2-.5-2.2.7-1.6 1.8" }]],
    tabs: [["rect", { x: "3", y: "5", width: "11", height: "10", rx: "2" }], ["path", { d: "M7 5V3.8h8.2a1.8 1.8 0 0 1 1.8 1.8V12h-3" }]],
    moon: [["path", { d: "M15.7 12.6A6.7 6.7 0 0 1 7.4 4.3 6.7 6.7 0 1 0 15.7 12.6Z" }]],
    info: [["circle", { cx: "10", cy: "10", r: "7" }], ["path", { d: "M10 9v4M10 6.5h.01" }]],
  });

  function el(tag, options, children) {
    const node = document.createElement(tag);
    const config = options || {};

    for (const [key, value] of Object.entries(config)) {
      if (value == null || value === false) continue;
      if (key === "className") node.className = value;
      else if (key === "text") node.textContent = String(value);
      else if (key === "dataset") Object.assign(node.dataset, value);
      else if (key === "style") {
        for (const [property, styleValue] of Object.entries(value)) {
          if (property.startsWith("--") || property.includes("-")) node.style.setProperty(property, styleValue);
          else node.style[property] = styleValue;
        }
      }
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key in node && !key.startsWith("aria")) node[key] = value;
      else node.setAttribute(key, value === true ? "" : String(value));
    }

    const values = Array.isArray(children) ? children : children == null ? [] : [children];
    for (const child of values) {
      if (child == null || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }

    return node;
  }

  function icon(name, label) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", label ? "false" : "true");
    if (label) {
      svg.setAttribute("role", "img");
      const title = document.createElementNS(SVG_NS, "title");
      title.textContent = label;
      svg.append(title);
    }

    for (const [tag, attributes] of ICONS[name] || ICONS.info) {
      const child = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attributes)) child.setAttribute(key, value);
      svg.append(child);
    }
    return svg;
  }

  function iconButton(name, label, onClick, className) {
    return el("button", {
      className: className || "icon-button",
      type: "button",
      title: label,
      "aria-label": label,
      onClick,
    }, icon(name));
  }

  function clamp(value, minimum, maximum, fallback) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.min(maximum, Math.max(minimum, numeric)) : fallback;
  }

  function resolveTheme(theme) {
    if (theme === "light" || theme === "dark") return theme;
    return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }

  function applyPreferences(preferences) {
    const prefs = preferences || {};
    appliedPreferences = prefs;
    const rootNode = document.documentElement;
    rootNode.dataset.theme = resolveTheme(prefs.theme);
    rootNode.style.setProperty("--accent-primary", typeof prefs.accent === "string" ? prefs.accent : "#8fe5d2");
    rootNode.style.setProperty("--accent-secondary", typeof prefs.accent === "string" ? prefs.accent : "#b8f1e5");
    rootNode.style.setProperty("--radius-large", `${clamp(prefs.radius, 0, 34, 22)}px`);
    rootNode.style.setProperty("--radius-medium", `${Math.round(clamp(prefs.radius, 0, 34, 22) * 0.72)}px`);
    rootNode.style.setProperty("--blur-medium", `${clamp(prefs.blur, 0, 40, 20)}px`);
    rootNode.style.setProperty("--blur-large", `${Math.min(48, clamp(prefs.blur, 0, 40, 20) + 10)}px`);

    const alpha = clamp(prefs.transparency, 0.5, 1, 0.88);
    const theme = rootNode.dataset.theme;
    rootNode.style.setProperty("--browser-panel", theme === "light" ? `rgba(255, 255, 255, ${alpha})` : `rgba(5, 18, 16, ${alpha})`);
    rootNode.dataset.animations = prefs.animations === false ? "off" : "on";
    if (audioGraph && audioGraph.context.state !== "closed") {
      const volume = clamp(prefs.volume, 0, 1, 0.4);
      audioGraph.bus.gain.setValueAtTime(volume, audioGraph.context.currentTime);
      const shouldRunAudio = volume > 0 && prefs.sound === true;
      if (!shouldRunAudio && audioGraph.context.state === "running") {
        audioGraph.context.suspend().catch(() => {});
      }
    }
  }

  function ensureAudioGraph() {
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) return null;

    if (audioGraph && audioGraph.context.state === "closed") audioGraph = null;
    if (!audioGraph) {
      const context = new AudioContextClass({ latencyHint: "interactive" });
      const bus = context.createGain();
      const highpass = context.createBiquadFilter();
      const lowpass = context.createBiquadFilter();
      bus.gain.value = clamp(appliedPreferences && appliedPreferences.volume, 0, 1, 0.4);
      highpass.type = "highpass";
      highpass.frequency.value = 90;
      lowpass.type = "lowpass";
      lowpass.frequency.value = 9500;
      lowpass.Q.value = 0.3;
      bus.connect(highpass).connect(lowpass).connect(context.destination);
      audioGraph = { context, bus, resumePromise: null };
    }
    return audioGraph;
  }

  function useAudioGraph(callback) {
    try {
      const graph = ensureAudioGraph();
      if (!graph) return;
      const run = () => {
        if (graph.context.state !== "running" || audioGraph !== graph) return;
        try {
          callback(graph);
        } catch {
          // Synthesised feedback is optional and must never interrupt input.
        }
      };

      if (graph.context.state === "running") {
        run();
        return;
      }
      if (graph.context.state !== "suspended") return;
      if (!graph.resumePromise) {
        graph.resumePromise = graph.context.resume()
          .catch(() => {})
          .finally(() => {
            if (audioGraph === graph) graph.resumePromise = null;
          });
      }
      graph.resumePromise.then(run);
    } catch {
      // Audio feedback is optional and must never block a browser action.
    }
  }

  function playInterfaceTone() {
    if (!appliedPreferences || !appliedPreferences.sound || clamp(appliedPreferences.volume, 0, 1, 0) === 0) return;

    useAudioGraph((graph) => {
      if (!appliedPreferences || !appliedPreferences.sound || clamp(appliedPreferences.volume, 0, 1, 0) === 0) return;
      const { context, bus } = graph;
      const now = context.currentTime;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(540, now);
      oscillator.frequency.exponentialRampToValueAtTime(360, now + 0.075);
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(0.045, now + 0.008);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      oscillator.connect(envelope).connect(bus);
      oscillator.start(now);
      oscillator.stop(now + 0.09);
    });
  }

  matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (appliedPreferences && !["light", "dark"].includes(appliedPreferences.theme)) {
      applyPreferences(appliedPreferences);
    }
  });

  document.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("button, [role='button'], [role='menuitem'], [role='tab'], [role='option']")) {
      playInterfaceTone();
    }
  }, { capture: true });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && audioGraph && audioGraph.context.state === "running") {
      audioGraph.context.suspend().catch(() => {});
    }
  });

  window.addEventListener("pagehide", () => {
    const graph = audioGraph;
    audioGraph = null;
    if (graph && graph.context.state !== "closed") graph.context.close().catch(() => {});
  });

  function workspaceTabs(state) {
    const workspaces = Array.isArray(state && state.workspaces) ? state.workspaces : [];
    return workspaces.flatMap((workspace) => (Array.isArray(workspace.tabs) ? workspace.tabs.map((tab) => ({ tab, workspace })) : []));
  }

  function activeWorkspace(state) {
    const workspaces = Array.isArray(state && state.workspaces) ? state.workspaces : [];
    return workspaces.find((workspace) => workspace.id === state.activeWorkspaceId) || workspaces[0] || null;
  }

  function typeOfStateValue(value) {
    return value && typeof value === "object" ? value.type || null : value || null;
  }

  function safeText(value, fallback) {
    const text = String(value == null ? "" : value).trim();
    return text || fallback || "";
  }

  function initialFrom(value) {
    const text = safeText(value, "A");
    return Array.from(text)[0].toLocaleUpperCase();
  }

  function domainColor(value) {
    const input = safeText(value, "aether");
    let hash = 0;
    for (let index = 0; index < input.length; index += 1) hash = ((hash << 5) - hash + input.charCodeAt(index)) | 0;
    const palette = ["#8fe5d2", "#8fb8e5", "#c6a8f0", "#e5b478", "#e598a8", "#a8d58f"];
    return palette[Math.abs(hash) % palette.length];
  }

  root.AetherCommon = Object.freeze({
    activeWorkspace,
    applyPreferences,
    clamp,
    domainColor,
    el,
    icon,
    iconButton,
    initialFrom,
    resolveTheme,
    playInterfaceTone,
    safeText,
    typeOfStateValue,
    workspaceTabs,
  });
})(globalThis);
