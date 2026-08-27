'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const { AppController } = require('./app-controller');
const { installAetherProtocol, registerAetherScheme } = require('./protocol');
const { StateStore } = require('./state-store');

for (const stream of [process.stdout, process.stderr]) {
  stream?.on?.('error', (error) => {
    if (error?.code !== 'EPIPE') process.exitCode = 1;
  });
}

registerAetherScheme();
app.enableSandbox();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch(
  'disable-features',
  'AutofillServerCommunication,MediaRouter,OptimizationHints,InterestFeedContentSuggestions,PrivacySandboxAdsAPIs'
);

app.setName('Aether');

let controller;
let shutdownStarted = false;
let shutdownComplete = false;
const hasSingleInstanceLock = app.requestSingleInstanceLock();

function writeSmokeResult(result) {
  if (process.env.AETHER_SMOKE_TEST !== '1' || !process.env.AETHER_SMOKE_RESULT) return;
  try {
    fs.writeFileSync(process.env.AETHER_SMOKE_RESULT, `${JSON.stringify(result)}\n`, 'utf8');
  } catch (error) {
    console.error('Unable to write the Aether smoke-test result:', error);
  }
}

if (!hasSingleInstanceLock) {
  writeSmokeResult({ status: 'error', message: 'Aether could not acquire its single-instance lock.' });
  app.quit();
} else {
  app.on('second-instance', () => {
    const existing = controller?.windows.values().next().value;
    if (existing) existing.focus();
  });

  app.whenReady().then(async () => {
    await installAetherProtocol();
    const stateStore = new StateStore(path.join(app.getPath('userData'), 'aether-settings.json'));
    controller = new AppController(stateStore);

    app.on('web-contents-created', (_event, contents) => {
      contents.setMaxListeners(Math.max(32, Number(contents.getMaxListeners?.()) || 10));
      contents.on('will-attach-webview', (attachEvent) => attachEvent.preventDefault());
      contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    });

    const initialWindow = await controller.createWindow();
    if (process.env.AETHER_SMOKE_TEST === '1') {
      const extensions = initialWindow.getState().extensions;
      if (!Array.isArray(extensions) || extensions.length !== 3
        || extensions.some((extension) => extension.status !== 'active')) {
        throw new Error(`Bundled extensions failed smoke validation: ${JSON.stringify(extensions)}`);
      }
      const chromeSurface = initialWindow.surfaces.get('chrome');
      const chromeState = await chromeSurface?.webContents.executeJavaScript('globalThis.aetherUI.getState()');
      const chromeRegions = await chromeSurface?.webContents.executeJavaScript(`(() => {
        const region = (target) => {
          if (!target) return '';
          const style = getComputedStyle(target);
          return style.getPropertyValue('app-region') || style.getPropertyValue('-webkit-app-region');
        };
        const dragSurface = document.querySelector('.chrome-surface');
        const islands = [...document.querySelectorAll('.island')];
        const buttons = [...document.querySelectorAll('button:not(:disabled)')];
        const clickable = buttons.map((button) => {
          const bounds = button.getBoundingClientRect();
          const target = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
          return Boolean(target && target.closest('button') === button);
        });
        return {
          surface: region(dragSurface),
          islands: islands.map(region),
          buttons: buttons.map(region),
          clickable,
          clusters: document.querySelectorAll('.chrome-cluster').length,
        };
      })()`);
      const sidebarButtonBounds = await chromeSurface?.webContents.executeJavaScript(`(() => {
        const button = [...document.querySelectorAll('button:not(:disabled)')]
          .find((candidate) => candidate.getAttribute('aria-label') === 'Show sidebar');
        if (!button) return null;
        const bounds = button.getBoundingClientRect();
        return {
          x: Math.round(bounds.left + bounds.width / 2),
          y: Math.round(bounds.top + bounds.height / 2),
        };
      })()`);
      if (sidebarButtonBounds) {
        chromeSurface.webContents.focus();
        chromeSurface.webContents.sendInputEvent({
          type: 'mouseDown',
          x: sidebarButtonBounds.x,
          y: sidebarButtonBounds.y,
          button: 'left',
          clickCount: 1
        });
        chromeSurface.webContents.sendInputEvent({
          type: 'mouseUp',
          x: sidebarButtonBounds.x,
          y: sidebarButtonBounds.y,
          button: 'left',
          clickCount: 1
        });
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      const chromeBounds = chromeSurface?.getBounds();
      const hasLegacyChrome = ['drag', 'nav', 'status', 'control']
        .some((surfaceName) => initialWindow.surfaces.has(surfaceName));
      if (!chromeSurface
        || hasLegacyChrome
        || !chromeState?.activeWorkspaceId
        || !sidebarButtonBounds
        || initialWindow.sidebar !== true
        || chromeBounds?.x !== 0
        || chromeBounds?.y !== 0
        || chromeBounds?.height !== 84
        || chromeRegions?.surface.trim() !== 'drag'
        || chromeRegions?.clusters !== 3
        || chromeRegions?.islands.some((region) => region.trim() !== 'drag')
        || chromeRegions?.buttons.some((region) => region.trim() !== 'no-drag')
        || chromeRegions?.clickable.some((value) => !value)) {
        throw new Error(`Window chrome regions failed smoke validation: ${JSON.stringify({ chromeBounds, chromeRegions, hasLegacyChrome })}`);
      }
      writeSmokeResult({
        status: 'ready',
        extensions: extensions.map((extension) => extension.key),
        chromeRegions,
        chromeIpcRoundTrip: true,
        chromeNativeClick: true
      });
      console.log(`AETHER_SMOKE_READY extensions=${extensions.map((extension) => extension.key).join(',')} drag=ready`);
      setTimeout(() => app.quit(), 100);
    }

    app.on('activate', async () => {
      if (!controller.windows.size) await controller.createWindow();
    });
  }).catch((error) => {
    writeSmokeResult({ status: 'error', message: String(error?.stack || error) });
    console.error('Aether failed to start:', error);
    app.exit(1);
  });
}

app.on('before-quit', (event) => {
  if (!controller || shutdownComplete) return;
  event.preventDefault();
  if (shutdownStarted) return;
  shutdownStarted = true;
  controller.destroy()
    .catch((error) => console.error('Aether shutdown cleanup failed:', error))
    .finally(() => {
      shutdownComplete = true;
      app.quit();
    });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
