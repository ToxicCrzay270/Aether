'use strict';

const { EventEmitter } = require('node:events');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyTracker,
  configurePrivacySession,
  downloadSnapshot,
  permissionPolicy,
  permissionPromptKind,
  transformRequestHeaders,
  transformResponseHeaders
} = require('../src/main/privacy');

function preferences(overrides = {}) {
  return {
    privacy: {
      blockTrackers: true,
      blockThirdPartyCookies: true,
      doNotTrack: true,
      globalPrivacyControl: true,
      clearOnExit: false,
      ...overrides
    }
  };
}

class FakeWebRequest {
  onBeforeRequest(_filter, listener) {
    this.beforeRequest = listener;
  }

  onBeforeSendHeaders(_filter, listener) {
    this.beforeSendHeaders = listener;
  }

  onHeadersReceived(_filter, listener) {
    this.headersReceived = listener;
  }
}

class FakeSession extends EventEmitter {
  constructor() {
    super();
    this.webRequest = new FakeWebRequest();
    this.clearDataCalls = 0;
    this.closeConnectionsCalls = 0;
  }

  setPermissionCheckHandler(handler) {
    this.permissionCheckHandler = handler;
  }

  setPermissionRequestHandler(handler) {
    this.permissionRequestHandler = handler;
  }

  setDevicePermissionHandler(handler) {
    this.devicePermissionHandler = handler;
  }

  setDisplayMediaRequestHandler(handler) {
    this.displayMediaRequestHandler = handler;
  }

  async clearData(options) {
    this.clearDataCalls += 1;
    this.lastClearDataOptions = options;
  }

  async closeAllConnections() {
    this.closeConnectionsCalls += 1;
  }
}

class FakeDownload extends EventEmitter {
  constructor() {
    super();
    this.received = 25;
    this.total = 100;
  }

  getFilename() { return 'report.pdf'; }
  getURL() { return 'https://files.example/report.pdf'; }
  getStartTime() { return 1_700_000_000; }
  getSavePath() { return 'C:\\Downloads\\report.pdf'; }
  getReceivedBytes() { return this.received; }
  getTotalBytes() { return this.total; }
  isPaused() { return false; }
}

function invokeRequestListener(listener, details) {
  return new Promise((resolve) => listener(details, resolve));
}

test('tracker classification uses hostname boundaries and same-site context', () => {
  assert.equal(
    classifyTracker('https://www.google-analytics.com/collect', 'https://example.com/'),
    'analytics'
  );
  assert.equal(
    classifyTracker('https://ad.doubleclick.net/pixel', 'https://example.com/'),
    'advertising'
  );
  assert.equal(
    classifyTracker('https://google-analytics.com/docs', 'https://google-analytics.com/'),
    null
  );
  assert.equal(classifyTracker('https://notgoogle-analytics.com/collect', 'https://example.com/'), null);
  assert.equal(classifyTracker('invalid', 'https://example.com/'), null);
});

test('request header transform sends privacy signals and removes third-party cookies', () => {
  const original = { Cookie: 'session=secret', Accept: 'text/html', dnt: '0' };
  const transformed = transformRequestHeaders(original, {
    preferences: preferences(),
    thirdParty: true
  });
  assert.deepEqual(transformed.headers, {
    Accept: 'text/html',
    DNT: '1',
    'Sec-GPC': '1'
  });
  assert.equal(transformed.strippedCookies, 1);
  assert.equal(original.Cookie, 'session=secret');

  const firstParty = transformRequestHeaders({ Cookie: 'first=party' }, {
    preferences: preferences(),
    thirdParty: false
  });
  assert.equal(firstParty.headers.Cookie, 'first=party');
});

test('privacy signal preferences can be disabled explicitly', () => {
  const transformed = transformRequestHeaders({ DNT: '1', 'Sec-GPC': '1' }, {
    preferences: preferences({ doNotTrack: false, globalPrivacyControl: false }),
    thirdParty: false
  });
  assert.deepEqual(transformed.headers, {});
});

test('response header transform strips every third-party Set-Cookie value', () => {
  const transformed = transformResponseHeaders({
    'Content-Type': ['text/plain'],
    'set-cookie': ['one=1', 'two=2']
  }, {
    preferences: preferences(),
    thirdParty: true
  });
  assert.deepEqual(transformed.headers, { 'Content-Type': ['text/plain'] });
  assert.equal(transformed.strippedCookies, 2);
});

test('permission policy only prompts for camera, microphone and location', () => {
  assert.equal(permissionPolicy('fullscreen'), 'allow');
  assert.equal(permissionPolicy('media', { mediaTypes: ['audio', 'video'] }), 'prompt');
  assert.equal(permissionPromptKind('media', { mediaTypes: ['audio', 'video'] }), 'camera and microphone');
  assert.equal(permissionPolicy('geolocation'), 'prompt');
  assert.equal(permissionPolicy('notifications'), 'deny');
  assert.equal(permissionPolicy('hid'), 'deny');
  assert.equal(permissionPolicy('unknown-future-permission'), 'deny');
});

test('download snapshots expose bounded progress without changing the item', () => {
  const item = new FakeDownload();
  assert.deepEqual(downloadSnapshot(item, 'progressing'), {
    id: '1700000000:https://files.example/report.pdf',
    state: 'progressing',
    filename: 'report.pdf',
    url: 'https://files.example/report.pdf',
    savePath: 'C:\\Downloads\\report.pdf',
    receivedBytes: 25,
    totalBytes: 100,
    progress: 0.25,
    percent: 25,
    paused: false
  });
});

test('configurePrivacySession composes one network pipeline and reports blocks', async () => {
  const fakeSession = new FakeSession();
  const blocked = [];
  const downloads = [];
  const controller = configurePrivacySession({
    session: fakeSession,
    getPreferences: () => preferences(),
    getTopLevelUrl: (id) => id === 7 ? 'https://example.com/' : '',
    onBlocked: (...entry) => blocked.push(entry),
    onDownload: (snapshot) => downloads.push(snapshot)
  });

  assert.deepEqual(await invokeRequestListener(fakeSession.webRequest.beforeRequest, {
    webContentsId: 7,
    resourceType: 'script',
    url: 'https://www.google-analytics.com/collect'
  }), { cancel: true });
  assert.deepEqual(await invokeRequestListener(fakeSession.webRequest.beforeRequest, {
    webContentsId: 7,
    resourceType: 'mainFrame',
    url: 'https://doubleclick.net/'
  }), {});

  assert.deepEqual(await invokeRequestListener(fakeSession.webRequest.beforeSendHeaders, {
    webContentsId: 7,
    url: 'https://tracker.example.net/pixel',
    requestHeaders: { Cookie: 'id=secret' }
  }), {
    requestHeaders: { DNT: '1', 'Sec-GPC': '1' }
  });

  assert.deepEqual(await invokeRequestListener(fakeSession.webRequest.headersReceived, {
    webContentsId: 7,
    url: 'https://tracker.example.net/pixel',
    responseHeaders: { 'Set-Cookie': ['one=1', 'two=2'] }
  }), { responseHeaders: {} });

  assert.deepEqual(await invokeRequestListener(fakeSession.webRequest.beforeSendHeaders, {
    webContentsId: 7,
    resourceType: 'mainFrame',
    url: 'https://different.example.net/',
    requestHeaders: { Cookie: 'first=party' }
  }), {
    requestHeaders: { Cookie: 'first=party', DNT: '1', 'Sec-GPC': '1' }
  });
  assert.deepEqual(await invokeRequestListener(fakeSession.webRequest.headersReceived, {
    webContentsId: 7,
    resourceType: 'mainFrame',
    url: 'https://different.example.net/',
    responseHeaders: { 'Set-Cookie': ['session=kept'] }
  }), { responseHeaders: { 'Set-Cookie': ['session=kept'] } });

  assert.equal(blocked[0][1], 'trackers');
  assert.deepEqual(blocked.slice(1).map((entry) => [entry[1], entry[2]]), [
    ['cookies', 1],
    ['cookies', 2]
  ]);

  const webContents = { id: 7, getURL: () => 'https://example.com/' };
  assert.equal(fakeSession.permissionCheckHandler(webContents, 'fullscreen', 'https://example.com/', {}), true);
  assert.equal(fakeSession.permissionCheckHandler(webContents, 'fullscreen', 'https://evil.example.net/', {}), false);
  assert.equal(fakeSession.permissionCheckHandler(webContents, 'geolocation', 'https://example.com/', {}), false);
  assert.equal(fakeSession.permissionCheckHandler(null, 'fullscreen', '', {}), false);

  let permissionResult;
  fakeSession.permissionRequestHandler(webContents, 'notifications', (value) => { permissionResult = value; }, {});
  assert.equal(permissionResult, false);
  fakeSession.permissionRequestHandler(webContents, 'fullscreen', (value) => { permissionResult = value; }, {});
  assert.equal(permissionResult, true);
  fakeSession.permissionRequestHandler(webContents, 'fullscreen', (value) => { permissionResult = value; }, {
    requestingUrl: 'https://evil.example.net/'
  });
  assert.equal(permissionResult, false);
  fakeSession.permissionRequestHandler(webContents, 'geolocation', (value) => { permissionResult = value; }, {
    requestingUrl: 'https://evil.example.net/'
  });
  assert.equal(permissionResult, false);
  fakeSession.permissionRequestHandler(null, 'fullscreen', (value) => { permissionResult = value; }, {});
  assert.equal(permissionResult, false);
  assert.equal(fakeSession.devicePermissionHandler({}), false);

  const item = new FakeDownload();
  fakeSession.emit('will-download', {}, item, webContents);
  item.received = 50;
  item.emit('updated', {}, 'progressing');
  item.emit('done', {}, 'completed');
  assert.deepEqual(downloads.map((entry) => entry.state), ['started', 'progressing', 'completed']);
  assert.equal(downloads[1].progress, 0.5);
  assert.equal(downloads[1].percent, 50);

  await controller.clearData();
  assert.equal(fakeSession.clearDataCalls, 1);
  assert.equal(fakeSession.closeConnectionsCalls, 1);

  await controller.destroy();
  assert.equal(fakeSession.webRequest.beforeRequest, null);
  assert.equal(fakeSession.permissionRequestHandler, null);
  assert.equal(fakeSession.devicePermissionHandler, null);
  assert.equal(fakeSession.displayMediaRequestHandler, null);
  assert.equal(fakeSession.listenerCount('will-download'), 0);
  assert.equal(fakeSession.clearDataCalls, 1, 'clear-on-exit was disabled');
});

test('destroy clears the session when clear-on-exit is enabled', async () => {
  const fakeSession = new FakeSession();
  const controller = configurePrivacySession({
    session: fakeSession,
    getPreferences: () => preferences({ clearOnExit: true })
  });
  await controller.destroy();
  assert.equal(fakeSession.clearDataCalls, 1);
  assert.equal(fakeSession.closeConnectionsCalls, 1);
  await controller.destroy();
  assert.equal(fakeSession.clearDataCalls, 1, 'destroy is idempotent');
});

test('extension-compatible privacy mode leaves webRequest to the extensions and preserves their origins', async () => {
  const fakeSession = new FakeSession();
  const extensionOrigin = `chrome-extension://${'a'.repeat(32)}`;
  const controller = configurePrivacySession({
    session: fakeSession,
    networkProtection: false,
    getPreferences: () => preferences(),
    getExcludedOrigins: () => [extensionOrigin, extensionOrigin, 'https://example.com']
  });

  assert.equal(fakeSession.webRequest.beforeRequest, undefined);
  assert.equal(fakeSession.webRequest.beforeSendHeaders, undefined);
  assert.equal(fakeSession.webRequest.headersReceived, undefined);
  await controller.clearData();
  assert.deepEqual(fakeSession.lastClearDataOptions, { excludeOrigins: [extensionOrigin] });
  await controller.destroy();
  assert.equal(fakeSession.webRequest.beforeRequest, undefined);
});
