'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { EventEmitter } = require('node:events');
const { ExtensionManager } = require('../src/main/extension-manager');

const bundledRoot = path.join(__dirname, '..', 'resources', 'extensions');
const extensionIds = Object.freeze({
  adguard: 'a'.repeat(32),
  privacybadger: 'b'.repeat(32),
  darkreader: 'c'.repeat(32)
});
const versions = Object.freeze({ adguard: '5.5.1.0', privacybadger: '2026.8.7', darkreader: '4.9.129' });

class FakeLayer {
  constructor(options) {
    this.options = options;
    this.tabs = new Set();
    FakeLayer.last = this;
  }

  addTab(contents) { this.tabs.add(contents); }
  selectTab(contents) { this.selected = contents; }
  removeTab(contents) { this.tabs.delete(contents); }
  getContextMenuItems() { return []; }
}

function fakeSession(failingKey = '') {
  const calls = [];
  return {
    calls,
    extensions: {
      async loadExtension(directory, options) {
        const key = path.basename(directory);
        calls.push({ key, options });
        if (key === failingKey) throw new Error('synthetic load failure');
        return { id: extensionIds[key], name: key, version: versions[key] };
      }
    }
  };
}

test('loads each verified bundle once and exposes only known management URLs', async () => {
  const session = fakeSession();
  const manager = new ExtensionManager({ session, extensionRoot: bundledRoot, ExtensionsClass: FakeLayer });
  await manager.loadAll();
  await manager.loadAll();

  assert.deepEqual(session.calls.map((entry) => entry.key), ['adguard', 'privacybadger', 'darkreader']);
  assert.equal(session.calls.every((entry) => entry.options.allowFileAccess === false), true);
  assert.equal(manager.getState().every((entry) => entry.status === 'active'), true);
  assert.deepEqual(manager.getAllowedOrigins(), [
    `chrome-extension://${extensionIds.adguard}`,
    `chrome-extension://${extensionIds.privacybadger}`,
    `chrome-extension://${extensionIds.darkreader}`
  ]);
  assert.equal(manager.managementUrl('adguard'), `chrome-extension://${extensionIds.adguard}/pages/options.html`);
  assert.equal(manager.managementUrl('darkreader'), `chrome-extension://${extensionIds.darkreader}/ui/options/index.html`);
  assert.equal(manager.isBlockedStartupUrl(`chrome-extension://${extensionIds.privacybadger}/skin/firstRun.html`), true);
  assert.equal(manager.isBlockedStartupUrl(`chrome-extension://${extensionIds.privacybadger}/skin/options.html`), false);
  assert.equal(manager.isBlockedStartupUrl(`chrome-extension://${extensionIds.adguard}/skin/firstRun.html`), false);
  assert.equal(manager.managementUrl('../adguard'), null);
  assert.equal(manager.isAllowedExtensionUrl('chrome-extension://evil/options.html'), false);
  assert.equal(manager.isAllowedExtensionUrl(`https://${extensionIds.adguard}/pages/options.html`), false);
});

test('one broken extension does not prevent the other bundled extensions from loading', async () => {
  const manager = new ExtensionManager({
    session: fakeSession('privacybadger'),
    extensionRoot: bundledRoot,
    ExtensionsClass: FakeLayer
  });
  await manager.loadAll();
  assert.deepEqual(manager.getState().map(({ key, status }) => [key, status]), [
    ['adguard', 'active'],
    ['privacybadger', 'error'],
    ['darkreader', 'active']
  ]);
});

test('private state never advertises persistent extensions as active', async () => {
  const manager = new ExtensionManager({ session: fakeSession(), extensionRoot: bundledRoot, ExtensionsClass: FakeLayer });
  await manager.loadAll();
  assert.equal(manager.getState(true).every((entry) => entry.status === 'unavailable'), true);
});

test('tab integration is defensive during renderer teardown', () => {
  const manager = new ExtensionManager({ session: fakeSession(), extensionRoot: bundledRoot, ExtensionsClass: FakeLayer });
  const contents = new EventEmitter();
  contents.isDestroyed = () => false;
  manager.addTab(contents, {});
  manager.selectTab(contents);
  assert.equal(FakeLayer.last.tabs.has(contents), true);
  assert.equal(FakeLayer.last.selected, contents);
  contents.emit('destroyed');
  assert.equal(FakeLayer.last.tabs.has(contents), false);
});
