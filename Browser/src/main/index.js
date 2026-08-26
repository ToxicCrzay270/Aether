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
      const dragRegions = {};
      const interactiveRegions = {};
      for (const surfaceName of ['nav', 'status', 'control']) {
        const surface = initialWindow.surfaces.get(surfaceName);
        const regions = await surface?.webContents.executeJavaScript(`(() => {
          const draggable = document.querySelector('.island');
          const buttons = [...document.querySelectorAll('button')];
          const handle = document.querySelector('.window-drag-handle');
          const region = (target) => {
            if (!target) return '';
            const style = getComputedStyle(target);
            return style.getPropertyValue('app-region') || style.getPropertyValue('-webkit-app-region');
          };
          return { draggable: region(draggable), buttons: buttons.map(region), handle: region(handle) };
        })()`);
        dragRegions[surfaceName] = regions?.draggable || '';
        interactiveRegions[surfaceName] = regions?.buttons || [];
        if (surfaceName === 'control') dragRegions.handle = regions?.handle || '';
      }
      if (initialWindow.surfaces.has('drag')
        || Object.values(dragRegions).some((region) => region.trim() !== 'drag')
        || Object.values(interactiveRegions).flat().some((region) => region.trim() !== 'no-drag')) {
        throw new Error(`Window chrome regions failed smoke validation: ${JSON.stringify({ dragRegions, interactiveRegions })}`);
      }
      writeSmokeResult({
        status: 'ready',
        extensions: extensions.map((extension) => extension.key),
        chromeRegions: { drag: dragRegions, interactive: interactiveRegions }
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
