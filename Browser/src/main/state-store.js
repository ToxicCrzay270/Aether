'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { ACCENTS, SEARCH_ENGINES, cloneDefaults } = require('../shared/defaults');

const BOOLEAN_PATHS = new Set([
  'animations',
  'floating',
  'autoHide',
  'sound',
  'historyEnabled',
  'restoreSession',
  'privacy.blockTrackers',
  'privacy.blockThirdPartyCookies',
  'privacy.stripTrackingParams',
  'privacy.doNotTrack',
  'privacy.globalPrivacyControl',
  'privacy.httpsOnly',
  'privacy.clearOnExit',
  'privacy.webRtcNonProxiedUdp'
]);

function clampNumber(value, minimum, maximum) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return minimum;
  return Math.min(maximum, Math.max(minimum, numeric));
}

function normalisePreference(pathName, value) {
  if (BOOLEAN_PATHS.has(pathName)) return Boolean(value);

  switch (pathName) {
    case 'theme':
      return ['dark', 'light', 'automatic'].includes(value) ? value : 'dark';
    case 'accent': {
      const accents = Object.values(ACCENTS);
      return accents.includes(String(value).toLowerCase()) ? String(value).toLowerCase() : ACCENTS.mint;
    }
    case 'transparency':
      return clampNumber(value, 0.5, 1);
    case 'blur':
      return Math.round(clampNumber(value, 0, 40));
    case 'radius':
      return Math.round(clampNumber(value, 0, 34));
    case 'autoHideDelay':
      return Math.round(clampNumber(value, 800, 10000));
    case 'volume':
      return clampNumber(value, 0, 1);
    case 'searchEngine':
      return Object.hasOwn(SEARCH_ENGINES, value) ? value : 'duckduckgo';
    default:
      throw new Error(`Unknown preference: ${pathName}`);
  }
}

function setAtPath(target, pathName, value) {
  const parts = pathName.split('.');
  let cursor = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index];
    if (!cursor[part] || typeof cursor[part] !== 'object') cursor[part] = {};
    cursor = cursor[part];
  }
  cursor[parts.at(-1)] = value;
}

function mergeKnownPreferences(input) {
  const output = cloneDefaults();
  if (!input || typeof input !== 'object') return output;

  const candidatePaths = [
    'theme', 'accent', 'transparency', 'blur', 'radius', 'animations', 'floating',
    'autoHide', 'autoHideDelay', 'sound', 'volume', 'searchEngine', 'historyEnabled',
    'restoreSession', 'privacy.blockTrackers', 'privacy.blockThirdPartyCookies',
    'privacy.stripTrackingParams', 'privacy.doNotTrack', 'privacy.globalPrivacyControl',
    'privacy.httpsOnly', 'privacy.clearOnExit', 'privacy.webRtcNonProxiedUdp'
  ];

  for (const pathName of candidatePaths) {
    const parts = pathName.split('.');
    let cursor = input;
    for (const part of parts) {
      if (cursor == null || !Object.hasOwn(cursor, part)) {
        cursor = undefined;
        break;
      }
      cursor = cursor[part];
    }
    if (cursor !== undefined) setAtPath(output, pathName, normalisePreference(pathName, cursor));
  }

  return output;
}

class StateStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.preferences = cloneDefaults();
    this.load();
  }

  load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      this.preferences = mergeKnownPreferences(parsed.preferences);
      if (parsed.preferences && Object.hasOwn(parsed.preferences, 'typingSound')) {
        try {
          this.save();
        } catch (error) {
          console.warn('Aether could not remove the retired typing-sound setting:', error.message);
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Aether could not read its local settings:', error.message);
      this.preferences = cloneDefaults();
    }
  }

  getPreferences() {
    return structuredClone(this.preferences);
  }

  updatePreference(pathName, value) {
    const normalised = normalisePreference(pathName, value);
    setAtPath(this.preferences, pathName, normalised);
    this.save();
    return this.getPreferences();
  }

  save() {
    const directory = path.dirname(this.filePath);
    const temporary = `${this.filePath}.tmp`;
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(temporary, `${JSON.stringify({ version: 1, preferences: this.preferences }, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    fs.renameSync(temporary, this.filePath);
  }
}

module.exports = {
  StateStore,
  mergeKnownPreferences,
  normalisePreference
};
