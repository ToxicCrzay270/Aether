'use strict';

const ACCENTS = Object.freeze({
  mint: '#8fe5d2',
  blue: '#8fb8e5',
  violet: '#c6a8f0',
  amber: '#e5b478'
});

const DEFAULT_PREFERENCES = Object.freeze({
  theme: 'dark',
  accent: ACCENTS.mint,
  transparency: 0.88,
  blur: 20,
  radius: 22,
  animations: true,
  floating: true,
  autoHide: false,
  autoHideDelay: 2000,
  sound: false,
  volume: 0.4,
  searchEngine: 'duckduckgo',
  historyEnabled: false,
  restoreSession: false,
  privacy: Object.freeze({
    blockTrackers: true,
    blockThirdPartyCookies: true,
    stripTrackingParams: true,
    doNotTrack: true,
    globalPrivacyControl: true,
    httpsOnly: true,
    clearOnExit: true,
    webRtcNonProxiedUdp: false
  })
});

const WORKSPACE_TEMPLATES = Object.freeze([
  Object.freeze({ id: 'personal', name: 'Personal', accent: ACCENTS.mint }),
  Object.freeze({ id: 'development', name: 'Development', accent: ACCENTS.blue }),
  Object.freeze({ id: 'research', name: 'Research', accent: ACCENTS.violet })
]);

const SEARCH_ENGINES = Object.freeze({
  duckduckgo: 'https://duckduckgo.com/?q=',
  startpage: 'https://www.startpage.com/sp/search?query=',
  brave: 'https://search.brave.com/search?q='
});

function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_PREFERENCES));
}

module.exports = {
  ACCENTS,
  DEFAULT_PREFERENCES,
  SEARCH_ENGINES,
  WORKSPACE_TEMPLATES,
  cloneDefaults
};
