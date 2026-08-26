'use strict';

const net = require('node:net');
const { getDomain } = require('tldts');
const { DEFAULT_PREFERENCES, SEARCH_ENGINES } = require('../shared/defaults');

const INTERNAL_HOSTS = new Set(['newtab', 'settings']);
const TRACKING_PARAMETER_NAMES = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'ref_src'
]);

function privacyPreferences(preferences) {
  return {
    ...DEFAULT_PREFERENCES.privacy,
    ...(preferences && typeof preferences === 'object' && preferences.privacy && typeof preferences.privacy === 'object'
      ? preferences.privacy
      : {})
  };
}

function parseUrl(value) {
  try {
    return new URL(String(value));
  } catch {
    return null;
  }
}

function normaliseHostname(hostname) {
  return String(hostname || '')
    .toLowerCase()
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .replace(/\.$/, '');
}

function isLocalOrLoopbackHost(hostname) {
  const host = normaliseHostname(hostname);
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') return true;
  if (net.isIP(host) === 4) return host.split('.')[0] === '127';
  if (net.isIP(host) === 6) {
    return /^::ffff:127(?:\.\d{1,3}){3}$/.test(host) || /^::ffff:7f[0-9a-f]{2}:/.test(host);
  }
  return false;
}

function isAllowedInternalUrl(parsed) {
  if (parsed.protocol !== 'aether:' || !INTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  return !parsed.username
    && !parsed.password
    && !parsed.port
    && (parsed.pathname === '' || parsed.pathname === '/')
    && !parsed.search
    && !parsed.hash;
}

function isAllowedTopLevelUrl(url) {
  const parsed = parseUrl(url);
  if (!parsed) return false;
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return Boolean(parsed.hostname);
  return isAllowedInternalUrl(parsed);
}

function domainFromUrl(url) {
  const parsed = parseUrl(url);
  if (!parsed || !parsed.hostname) return '';
  const hostname = normaliseHostname(parsed.hostname);
  return hostname.replace(/^www\./, '');
}

function isTrackingParameter(name) {
  const normalised = String(name || '').toLowerCase();
  return normalised.startsWith('utm_') || TRACKING_PARAMETER_NAMES.has(normalised);
}

function stripTrackingParameters(parsed) {
  const entries = Array.from(parsed.searchParams.entries());
  if (!entries.some(([name]) => isTrackingParameter(name))) return 0;

  const retained = new URLSearchParams();
  let strippedCount = 0;
  for (const [name, value] of entries) {
    if (isTrackingParameter(name)) {
      strippedCount += 1;
    } else {
      retained.append(name, value);
    }
  }
  const nextSearch = retained.toString();
  parsed.search = nextSearch ? `?${nextSearch}` : '';
  return strippedCount;
}

function sanitiseNavigationUrl(url, preferences = DEFAULT_PREFERENCES) {
  const parsed = parseUrl(url);
  if (!parsed || !isAllowedTopLevelUrl(parsed.href)) {
    throw new TypeError('Unsupported navigation URL');
  }

  if (parsed.protocol === 'aether:') {
    return { url: parsed.href, strippedCount: 0 };
  }

  const privacy = privacyPreferences(preferences);
  let strippedCount = 0;
  if (privacy.stripTrackingParams) strippedCount = stripTrackingParameters(parsed);
  if (privacy.httpsOnly && parsed.protocol === 'http:' && !isLocalOrLoopbackHost(parsed.hostname)) {
    parsed.protocol = 'https:';
  }

  return { url: parsed.href, strippedCount };
}

function looksLikeNavigableHost(input) {
  if (!input || /\s/.test(input)) return false;
  const prefixed = input.startsWith('//') ? `https:${input}` : `https://${input}`;
  const parsed = parseUrl(prefixed);
  if (!parsed || !parsed.hostname || parsed.username || parsed.password) return false;
  const host = normaliseHostname(parsed.hostname);
  return isLocalOrLoopbackHost(host) || net.isIP(host) !== 0 || host.includes('.');
}

function searchUrl(input, preferences) {
  const engineName = preferences && typeof preferences === 'object' ? preferences.searchEngine : undefined;
  const template = Object.hasOwn(SEARCH_ENGINES, engineName)
    ? SEARCH_ENGINES[engineName]
    : SEARCH_ENGINES[DEFAULT_PREFERENCES.searchEngine];
  return `${template}${encodeURIComponent(input)}`;
}

function normaliseNavigationInput(input, preferences = DEFAULT_PREFERENCES) {
  const value = String(input ?? '').trim();
  if (!value) return { url: 'aether://newtab/', strippedCount: 0 };

  const explicit = parseUrl(value);
  if (explicit && isAllowedTopLevelUrl(explicit.href)) {
    return sanitiseNavigationUrl(explicit.href, preferences);
  }

  if (looksLikeNavigableHost(value)) {
    const candidate = value.startsWith('//')
      ? `https:${value}`
      : `${isLocalOrLoopbackHost(parseUrl(`https://${value}`)?.hostname) ? 'http' : 'https'}://${value}`;
    return sanitiseNavigationUrl(candidate, preferences);
  }

  return sanitiseNavigationUrl(searchUrl(value, preferences), preferences);
}

function registrableDomain(hostname) {
  const host = normaliseHostname(hostname);
  if (!host) return '';
  if (isLocalOrLoopbackHost(host)) return host === '::1' || net.isIP(host) ? host : 'localhost';
  if (net.isIP(host)) return host;

  return getDomain(host, { allowPrivateDomains: true }) || host;
}

function isThirdParty(requestUrl, topLevelUrl) {
  const request = parseUrl(requestUrl);
  const topLevel = parseUrl(topLevelUrl);
  if (!request?.hostname || !topLevel?.hostname) return false;

  const requestHost = normaliseHostname(request.hostname);
  const topLevelHost = normaliseHostname(topLevel.hostname);
  if (requestHost === topLevelHost) return false;
  return registrableDomain(requestHost) !== registrableDomain(topLevelHost);
}

module.exports = {
  domainFromUrl,
  isAllowedTopLevelUrl,
  isLocalOrLoopbackHost,
  isThirdParty,
  normaliseNavigationInput,
  registrableDomain,
  sanitiseNavigationUrl
};
