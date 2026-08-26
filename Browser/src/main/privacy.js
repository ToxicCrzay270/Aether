'use strict';

const { DEFAULT_PREFERENCES } = require('../shared/defaults');
const { domainFromUrl, isThirdParty } = require('./url');

const TRACKER_HOSTS = new Map([
  ['2o7.net', 'analytics'],
  ['ads-twitter.com', 'advertising'],
  ['analytics.tiktok.com', 'analytics'],
  ['analytics.twitter.com', 'analytics'],
  ['app-measurement.com', 'analytics'],
  ['bat.bing.com', 'analytics'],
  ['branch.io', 'analytics'],
  ['clarity.ms', 'analytics'],
  ['connect.facebook.net', 'social'],
  ['doubleclick.net', 'advertising'],
  ['google-analytics.com', 'analytics'],
  ['googleadservices.com', 'advertising'],
  ['googlesyndication.com', 'advertising'],
  ['googletagmanager.com', 'analytics'],
  ['hotjar.com', 'analytics'],
  ['mixpanel.com', 'analytics'],
  ['omtrdc.net', 'analytics'],
  ['px.ads.linkedin.com', 'advertising'],
  ['quantserve.com', 'analytics'],
  ['scorecardresearch.com', 'analytics'],
  ['segment.com', 'analytics'],
  ['segment.io', 'analytics'],
  ['snap.licdn.com', 'social']
]);

const SAFE_PERMISSIONS = new Set([
  'clipboard-sanitized-write',
  'fullscreen',
  'pointerlock'
]);

const PROMPT_PERMISSIONS = new Set([
  'audiocapture',
  'camera',
  'geolocation',
  'media',
  'microphone',
  'videocapture'
]);

function getPrivacyPreferences(preferences) {
  return {
    ...DEFAULT_PREFERENCES.privacy,
    ...(preferences && typeof preferences === 'object' && preferences.privacy && typeof preferences.privacy === 'object'
      ? preferences.privacy
      : {})
  };
}

function hostnameFromUrl(url) {
  try {
    return new URL(String(url)).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

function hostMatches(hostname, listedHost) {
  return hostname === listedHost || hostname.endsWith(`.${listedHost}`);
}

function classifyTracker(requestUrl, topLevelUrl = '') {
  const hostname = hostnameFromUrl(requestUrl);
  if (!hostname || (topLevelUrl && !isThirdParty(requestUrl, topLevelUrl))) return null;
  for (const [listedHost, category] of TRACKER_HOSTS) {
    if (hostMatches(hostname, listedHost)) return category;
  }
  return null;
}

function cloneHeaders(headers) {
  const output = {};
  for (const [name, value] of Object.entries(headers || {})) {
    output[name] = Array.isArray(value) ? [...value] : value;
  }
  return output;
}

function deleteHeader(headers, targetName) {
  let removed = 0;
  for (const name of Object.keys(headers)) {
    if (name.toLowerCase() !== targetName.toLowerCase()) continue;
    const value = headers[name];
    removed += Array.isArray(value) ? value.length : 1;
    delete headers[name];
  }
  return removed;
}

function setHeader(headers, name, value) {
  deleteHeader(headers, name);
  headers[name] = value;
}

function transformRequestHeaders(headers, options = {}) {
  const output = cloneHeaders(headers);
  const privacy = getPrivacyPreferences(options.preferences);
  let strippedCookies = 0;

  if (options.thirdParty && privacy.blockThirdPartyCookies) {
    strippedCookies += deleteHeader(output, 'cookie');
    strippedCookies += deleteHeader(output, 'cookie2');
  }

  if (privacy.doNotTrack) setHeader(output, 'DNT', '1');
  else deleteHeader(output, 'DNT');

  if (privacy.globalPrivacyControl) setHeader(output, 'Sec-GPC', '1');
  else deleteHeader(output, 'Sec-GPC');

  return { headers: output, strippedCookies };
}

function transformResponseHeaders(headers, options = {}) {
  const output = cloneHeaders(headers);
  const privacy = getPrivacyPreferences(options.preferences);
  let strippedCookies = 0;

  if (options.thirdParty && privacy.blockThirdPartyCookies) {
    strippedCookies += deleteHeader(output, 'set-cookie');
    strippedCookies += deleteHeader(output, 'set-cookie2');
  }

  return { headers: output, strippedCookies };
}

function permissionPromptKind(permission, details = {}) {
  const normalised = String(permission || '').toLowerCase();
  if (normalised === 'geolocation') return 'location';
  if (normalised === 'camera' || normalised === 'videocapture') return 'camera';
  if (normalised === 'microphone' || normalised === 'audiocapture') return 'microphone';
  if (normalised !== 'media') return null;

  const mediaTypes = Array.isArray(details.mediaTypes)
    ? details.mediaTypes.map((type) => String(type).toLowerCase())
    : [];
  const camera = mediaTypes.includes('video');
  const microphone = mediaTypes.includes('audio');
  if (camera && microphone) return 'camera and microphone';
  if (camera) return 'camera';
  if (microphone) return 'microphone';
  return 'camera or microphone';
}

function permissionPolicy(permission, details = {}) {
  const normalised = String(permission || '').toLowerCase();
  if (SAFE_PERMISSIONS.has(normalised)) return 'allow';
  if (PROMPT_PERMISSIONS.has(normalised) && permissionPromptKind(permission, details)) return 'prompt';
  return 'deny';
}

function requestingUrlForPermission(webContents, details = {}) {
  return details.requestingUrl
    || details.securityOrigin
    || (typeof webContents?.getURL === 'function' ? webContents.getURL() : '')
    || '';
}

function permissionOriginLabel(url) {
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function isSameOrigin(firstUrl, secondUrl) {
  const first = permissionOriginLabel(firstUrl);
  const second = permissionOriginLabel(secondUrl);
  return Boolean(first && second && first === second);
}

async function promptForPermission({ webContents, permission, details, getParentWindow }) {
  let dialog;
  try {
    ({ dialog } = require('electron'));
  } catch {
    return false;
  }
  if (!dialog || typeof dialog.showMessageBox !== 'function') return false;

  const requestUrl = requestingUrlForPermission(webContents, details);
  const origin = permissionOriginLabel(requestUrl);
  const capability = permissionPromptKind(permission, details);
  if (!origin || !capability) return false;

  const options = {
    type: 'question',
    title: 'Site permission',
    message: `${origin} wants to use your ${capability}.`,
    detail: 'Allow this request once? Aether will ask again next time.',
    buttons: ['Allow once', 'Block'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  };

  try {
    const parent = typeof getParentWindow === 'function' ? getParentWindow(webContents) : null;
    const result = parent
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options);
    return result.response === 0;
  } catch {
    return false;
  }
}

function downloadSnapshot(item, state) {
  const safeCall = (method, fallback) => {
    try {
      return typeof item?.[method] === 'function' ? item[method]() : fallback;
    } catch {
      return fallback;
    }
  };

  const receivedBytes = Number(safeCall('getReceivedBytes', 0)) || 0;
  const totalBytes = Number(safeCall('getTotalBytes', 0)) || 0;
  const progress = totalBytes > 0 ? Math.min(1, Math.max(0, receivedBytes / totalBytes)) : null;
  const url = String(safeCall('getURL', '') || '');
  const startTime = Number(safeCall('getStartTime', 0)) || 0;
  return {
    id: `${startTime}:${url}`,
    state: String(state || 'progressing'),
    filename: String(safeCall('getFilename', '') || ''),
    url,
    savePath: String(safeCall('getSavePath', '') || ''),
    receivedBytes,
    totalBytes,
    progress,
    percent: progress === null ? 0 : Math.round(progress * 100),
    paused: Boolean(safeCall('isPaused', false))
  };
}

function configurePrivacySession(options) {
  const {
    session,
    networkProtection = true,
    getPreferences = () => DEFAULT_PREFERENCES,
    getTopLevelUrl = () => '',
    onBlocked = () => {},
    onDownload = () => {},
    getParentWindow = () => null,
    getExcludedOrigins = () => []
  } = options || {};

  if (!session || (networkProtection && !session.webRequest)) {
    throw new TypeError('A valid Electron session is required');
  }

  let destroyed = false;
  let destroyPromise = null;
  const requestFilter = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };
  const preferences = () => {
    try {
      return getPreferences() || DEFAULT_PREFERENCES;
    } catch {
      return DEFAULT_PREFERENCES;
    }
  };
  const topLevelUrl = (webContentsId) => {
    try {
      return getTopLevelUrl(webContentsId) || '';
    } catch {
      return '';
    }
  };
  const reportBlocked = (webContentsId, category, amount, metadata) => {
    if (destroyed || !Number.isInteger(webContentsId)) return;
    try {
      onBlocked(webContentsId, category, amount, metadata);
    } catch {
      // Reporting must never interrupt the network callback.
    }
  };

  if (networkProtection) {
    session.webRequest.onBeforeRequest(requestFilter, (details, callback) => {
      const currentPreferences = preferences();
      const topUrl = topLevelUrl(details.webContentsId);
      const trackerCategory = details.resourceType === 'mainFrame'
        ? null
        : classifyTracker(details.url, topUrl);
      if (getPrivacyPreferences(currentPreferences).blockTrackers && trackerCategory) {
        reportBlocked(details.webContentsId, 'trackers', 1, {
          trackerCategory,
          url: details.url
        });
        callback({ cancel: true });
        return;
      }
      callback({});
    });

    session.webRequest.onBeforeSendHeaders(requestFilter, (details, callback) => {
      const currentPreferences = preferences();
      const thirdParty = details.resourceType !== 'mainFrame'
        && isThirdParty(details.url, topLevelUrl(details.webContentsId));
      const transformed = transformRequestHeaders(details.requestHeaders, {
        preferences: currentPreferences,
        thirdParty
      });
      if (transformed.strippedCookies) {
        reportBlocked(details.webContentsId, 'cookies', transformed.strippedCookies, { direction: 'request' });
      }
      callback({ requestHeaders: transformed.headers });
    });

    session.webRequest.onHeadersReceived(requestFilter, (details, callback) => {
      const currentPreferences = preferences();
      const thirdParty = details.resourceType !== 'mainFrame'
        && isThirdParty(details.url, topLevelUrl(details.webContentsId));
      const transformed = transformResponseHeaders(details.responseHeaders, {
        preferences: currentPreferences,
        thirdParty
      });
      if (transformed.strippedCookies) {
        reportBlocked(details.webContentsId, 'cookies', transformed.strippedCookies, { direction: 'response' });
      }
      callback({ responseHeaders: transformed.headers });
    });
  }

  if (typeof session.setPermissionCheckHandler === 'function') {
    session.setPermissionCheckHandler((webContents, permission, requestingOrigin, details = {}) => {
      if (permissionPolicy(permission, details) !== 'allow') return false;
      const topUrl = topLevelUrl(webContents?.id);
      const requestUrl = requestingOrigin || details.requestingUrl || '';
      const embeddingUrl = details.embeddingOrigin || topUrl;
      return isSameOrigin(requestUrl, embeddingUrl);
    });
  }

  if (typeof session.setPermissionRequestHandler === 'function') {
    session.setPermissionRequestHandler((webContents, permission, callback, details = {}) => {
      const requestUrl = requestingUrlForPermission(webContents, details);
      const topUrl = topLevelUrl(webContents?.id)
        || (typeof webContents?.getURL === 'function' ? webContents.getURL() : '');
      if (!isSameOrigin(requestUrl, topUrl)) {
        callback(false);
        return;
      }

      const policy = permissionPolicy(permission, details);
      if (policy === 'allow') {
        callback(true);
        return;
      }
      if (policy === 'deny') {
        callback(false);
        return;
      }

      promptForPermission({ webContents, permission, details, getParentWindow })
        .then((allowed) => callback(Boolean(allowed)))
        .catch(() => callback(false));
    });
  }

  session.setDevicePermissionHandler?.(() => false);
  session.setDisplayMediaRequestHandler?.((_request, callback) => callback({}));

  const notifyDownload = (item, state, contents) => {
    if (destroyed) return;
    try {
      onDownload(downloadSnapshot(item, state), item, contents);
    } catch {
      // A UI failure must not alter the underlying download.
    }
  };
  const handleDownload = (_event, item, contents) => {
    notifyDownload(item, 'started', contents);
    item?.on?.('updated', (_downloadEvent, state) => notifyDownload(item, state || 'progressing', contents));
    item?.once?.('done', (_downloadEvent, state) => notifyDownload(item, state || 'completed', contents));
  };
  session.on?.('will-download', handleDownload);

  async function clearData() {
    if (typeof session.clearData === 'function') {
      let origins = [];
      try {
        const values = getExcludedOrigins();
        if (Array.isArray(values)) {
          origins = [...new Set(values.filter((value) => /^chrome-extension:\/\/[a-p]{32}$/.test(String(value))))];
        }
      } catch {
        origins = [];
      }
      await session.clearData(origins.length ? { excludeOrigins: origins } : undefined);
    } else {
      const clearing = [];
      if (typeof session.clearStorageData === 'function') clearing.push(session.clearStorageData());
      if (typeof session.clearCache === 'function') clearing.push(session.clearCache());
      await Promise.all(clearing);
    }
    if (typeof session.closeAllConnections === 'function') await session.closeAllConnections();
  }

  function destroy() {
    if (destroyPromise) return destroyPromise;
    destroyPromise = (async () => {
      destroyed = true;
      if (networkProtection) {
        session.webRequest.onBeforeRequest(requestFilter, null);
        session.webRequest.onBeforeSendHeaders(requestFilter, null);
        session.webRequest.onHeadersReceived(requestFilter, null);
      }
      session.setPermissionCheckHandler?.(null);
      session.setPermissionRequestHandler?.(null);
      session.setDevicePermissionHandler?.(null);
      session.setDisplayMediaRequestHandler?.(null);
      session.removeListener?.('will-download', handleDownload);
      if (getPrivacyPreferences(preferences()).clearOnExit) await clearData();
    })();
    return destroyPromise;
  }

  return { clearData, destroy };
}

module.exports = {
  classifyTracker,
  configurePrivacySession,
  downloadSnapshot,
  getPrivacyPreferences,
  isSameOrigin,
  permissionPolicy,
  permissionPromptKind,
  transformRequestHeaders,
  transformResponseHeaders
};
