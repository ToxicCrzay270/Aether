'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  EXTENSION_DEFINITIONS,
  isPathInside,
  loadExtensionCatalog,
  validateExtensionDefinition
} = require('../src/main/extension-catalog');

const bundledRoot = path.join(__dirname, '..', 'resources', 'extensions');

test('the bundled catalog contains exactly the three pinned extensions', () => {
  const catalog = loadExtensionCatalog(bundledRoot);
  assert.deepEqual(catalog.map(({ key, version }) => [key, version]), [
    ['adguard', '5.5.1.0'],
    ['privacybadger', '2026.8.7'],
    ['darkreader', '4.9.129']
  ]);
  for (const entry of catalog) {
    assert.equal(entry.manifest.manifest_version, 2);
    assert.equal(isPathInside(fs.realpathSync(bundledRoot), entry.directory), true);
  }
});

test('path containment rejects sibling and prefix-confusion paths', () => {
  assert.equal(isPathInside('C:\\extensions', 'C:\\extensions\\adguard'), true);
  assert.equal(isPathInside('C:\\extensions', 'C:\\extensions-evil\\adguard'), false);
  assert.equal(isPathInside('C:\\extensions', 'C:\\other'), false);
});

test('tampered manifests fail closed before Electron loads code', (context) => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-extension-test-'));
  context.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));
  const definition = EXTENSION_DEFINITIONS[0];
  const targetDirectory = path.join(temporaryRoot, definition.directory);
  fs.mkdirSync(path.join(targetDirectory, 'pages'), { recursive: true });
  fs.copyFileSync(path.join(bundledRoot, definition.directory, 'manifest.json'), path.join(targetDirectory, 'manifest.json'));
  fs.copyFileSync(path.join(bundledRoot, definition.directory, definition.managementPath), path.join(targetDirectory, definition.managementPath));
  fs.appendFileSync(path.join(targetDirectory, 'manifest.json'), ' ');
  assert.throws(
    () => validateExtensionDefinition(temporaryRoot, definition),
    /integrity check failed/
  );
});

test('AdGuard automatic setup keeps filtering but never opens vendor onboarding', () => {
  const background = fs.readFileSync(path.join(bundledRoot, 'adguard', 'pages', 'background.js'), 'utf8');
  assert.equal(background.includes('await PagesApi.openPostInstallPage();'), false);
  assert.equal(background.includes('await CommonFilterApi.initDefaultFilters(true);'), true);
});

test('Privacy Badger automatic setup never opens its first-run page', () => {
  const background = fs.readFileSync(path.join(bundledRoot, 'privacybadger', 'js', 'background.js'), 'utf8');
  assert.equal(background.includes('showIntroPage: false,'), true);
  assert.equal(background.includes('settings.setItem("showIntroPage", false);'), true);
  assert.equal(background.includes('settings.setItem("seenComic", true);'), true);
});

test('a changed file fails the complete bundle integrity check', () => {
  const definition = { ...EXTENSION_DEFINITIONS[2], bundleSha256: '0'.repeat(64) };
  assert.throws(
    () => validateExtensionDefinition(bundledRoot, definition),
    /bundle integrity check failed/
  );
});
