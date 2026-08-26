'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { StateStore, mergeKnownPreferences, normalisePreference } = require('../src/main/state-store');

test('removed mechanical typing preference is ignored', () => {
  const preferences = mergeKnownPreferences({ typingSound: true });
  assert.equal(Object.hasOwn(preferences, 'typingSound'), false);
  assert.throws(() => normalisePreference('typingSound', true), /Unknown preference/);
});

test('button and menu feedback remains user-controllable', () => {
  assert.equal(mergeKnownPreferences({ sound: true }).sound, true);
  assert.equal(normalisePreference('sound', 0), false);
  assert.equal(normalisePreference('sound', 1), true);
  assert.equal(normalisePreference('volume', -1), 0);
  assert.equal(normalisePreference('volume', 2), 1);
});

test('loading settings removes the retired typing-sound key from disk', (context) => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-state-test-'));
  const settingsPath = path.join(temporaryDirectory, 'aether-settings.json');
  context.after(() => {
    const resolvedDirectory = path.resolve(temporaryDirectory);
    const resolvedTempRoot = `${path.resolve(os.tmpdir())}${path.sep}`;
    if (resolvedDirectory.startsWith(resolvedTempRoot) && path.basename(resolvedDirectory).startsWith('aether-state-test-')) {
      fs.rmSync(resolvedDirectory, { recursive: true, force: true });
    }
  });
  fs.writeFileSync(settingsPath, JSON.stringify({ preferences: { sound: true, typingSound: true } }), 'utf8');

  const store = new StateStore(settingsPath);
  const persisted = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));

  assert.equal(store.getPreferences().sound, true);
  assert.equal(Object.hasOwn(store.getPreferences(), 'typingSound'), false);
  assert.equal(Object.hasOwn(persisted.preferences, 'typingSound'), false);
});
