'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  domainFromUrl,
  isAllowedTopLevelUrl,
  isThirdParty,
  normaliseNavigationInput,
  registrableDomain,
  sanitiseNavigationUrl
} = require('../src/main/url');

function preferences(overrides = {}) {
  return {
    searchEngine: 'duckduckgo',
    privacy: {
      stripTrackingParams: true,
      httpsOnly: true,
      ...overrides
    }
  };
}

test('top-level URL policy only allows web URLs and the two internal pages', () => {
  assert.equal(isAllowedTopLevelUrl('https://example.com/path'), true);
  assert.equal(isAllowedTopLevelUrl('http://localhost:3000/'), true);
  assert.equal(isAllowedTopLevelUrl('aether://newtab/'), true);
  assert.equal(isAllowedTopLevelUrl('aether://settings'), true);
  assert.equal(isAllowedTopLevelUrl('aether://settings/appearance'), false);
  assert.equal(isAllowedTopLevelUrl('aether://newtab/?remote=true'), false);
  assert.equal(isAllowedTopLevelUrl('aether://unknown/'), false);
  assert.equal(isAllowedTopLevelUrl('file:///C:/secret.txt'), false);
  assert.equal(isAllowedTopLevelUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedTopLevelUrl('not a url'), false);
});

test('domainFromUrl returns a display-safe hostname', () => {
  assert.equal(domainFromUrl('https://www.Example.com/path'), 'example.com');
  assert.equal(domainFromUrl('https://sub.example.com/'), 'sub.example.com');
  assert.equal(domainFromUrl('http://[::1]:3000/'), '::1');
  assert.equal(domainFromUrl('aether://settings/'), 'settings');
  assert.equal(domainFromUrl('invalid'), '');
});

test('normaliseNavigationInput resolves bare hosts, local development and search', () => {
  assert.deepEqual(normaliseNavigationInput('example.com/docs', preferences()), {
    url: 'https://example.com/docs',
    strippedCount: 0
  });
  assert.deepEqual(normaliseNavigationInput('localhost:5173/path', preferences()), {
    url: 'http://localhost:5173/path',
    strippedCount: 0
  });
  assert.deepEqual(normaliseNavigationInput('127.0.0.1:8080', preferences()), {
    url: 'http://127.0.0.1:8080/',
    strippedCount: 0
  });
  assert.deepEqual(normaliseNavigationInput('privacy focused browser', preferences()), {
    url: 'https://duckduckgo.com/?q=privacy%20focused%20browser',
    strippedCount: 0
  });
  assert.deepEqual(normaliseNavigationInput('', preferences()), {
    url: 'aether://newtab/',
    strippedCount: 0
  });
});

test('normaliseNavigationInput uses only configured shared search engines', () => {
  assert.equal(
    normaliseNavigationInput('aether browser', { ...preferences(), searchEngine: 'brave' }).url,
    'https://search.brave.com/search?q=aether%20browser'
  );
  assert.equal(
    normaliseNavigationInput('aether browser', { ...preferences(), searchEngine: 'attacker' }).url,
    'https://duckduckgo.com/?q=aether%20browser'
  );
});

test('sanitiseNavigationUrl removes tracking parameters and upgrades public HTTP', () => {
  const result = sanitiseNavigationUrl(
    'http://example.com/page?utm_source=newsletter&id=42&FBCLID=abc&utm_medium=email&utm_source=again#part',
    preferences()
  );
  assert.equal(result.url, 'https://example.com/page?id=42#part');
  assert.equal(result.strippedCount, 4);
});

test('sanitiseNavigationUrl respects privacy switches and loopback HTTP', () => {
  assert.deepEqual(
    sanitiseNavigationUrl('http://localhost:3000/?utm_source=dev', preferences()),
    { url: 'http://localhost:3000/', strippedCount: 1 }
  );
  assert.deepEqual(
    sanitiseNavigationUrl('http://127.12.0.1:8080/', preferences()),
    { url: 'http://127.12.0.1:8080/', strippedCount: 0 }
  );
  assert.deepEqual(
    sanitiseNavigationUrl('http://[::ffff:7f00:1]:8080/', preferences()),
    { url: 'http://[::ffff:7f00:1]:8080/', strippedCount: 0 }
  );
  assert.deepEqual(
    sanitiseNavigationUrl(
      'http://example.com/?utm_source=kept',
      preferences({ stripTrackingParams: false, httpsOnly: false })
    ),
    { url: 'http://example.com/?utm_source=kept', strippedCount: 0 }
  );
  assert.throws(() => sanitiseNavigationUrl('file:///tmp/private', preferences()), /Unsupported navigation URL/);
});

test('third-party checks compare the registrable site rather than raw subdomains', () => {
  assert.equal(isThirdParty('https://cdn.example.com/app.js', 'https://www.example.com/'), false);
  assert.equal(isThirdParty('https://tracker.example.net/pixel', 'https://www.example.com/'), true);
  assert.equal(isThirdParty('https://static.shop.example.co.uk/a.js', 'https://www.example.co.uk/'), false);
  assert.equal(isThirdParty('https://alice.github.io/a.js', 'https://bob.github.io/'), true);
  assert.equal(isThirdParty('not a url', 'https://example.com/'), false);
  assert.equal(registrableDomain('news.example.co.uk'), 'example.co.uk');
});

test('third-party checks use the complete public suffix list', () => {
  assert.equal(isThirdParty('https://tracker.co.il/pixel', 'https://victim.co.il/'), true);
  assert.equal(isThirdParty('https://assets.example.co.il/app.js', 'https://www.example.co.il/'), false);
  assert.equal(isThirdParty('https://other.github.io/pixel', 'https://owner.github.io/'), true);
});
