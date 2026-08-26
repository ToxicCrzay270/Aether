'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const EXTENSION_DEFINITIONS = Object.freeze([
  Object.freeze({
    key: 'adguard',
    directory: 'adguard',
    name: 'AdGuard AdBlocker',
    version: '5.5.1.0',
    manifestName: '__MSG_name__',
    manifestSha256: '479bad32da8d25ce93cefd024b547f89c3ae1132bf88fef604a3d801a4b8b658',
    bundleSha256: '59ccc9e06bd18dd6e2287aaf297010cdcb0f74656404a05b937600ddb9ac93fe',
    managementPath: 'pages/options.html',
    description: 'Blocks ads, trackers and malicious requests with local filter lists.'
  }),
  Object.freeze({
    key: 'privacybadger',
    directory: 'privacybadger',
    name: 'Privacy Badger',
    version: '2026.8.7',
    manifestName: '__MSG_name__',
    manifestSha256: '9694fbbb97e7e3266940e7b3d109335ca6d951afc927608e8b41ae65c41ac368',
    bundleSha256: '9a891dec9bea1a91577f1e4e9c83218d08a1ad09dee67a80cc812ecbf97ed5fb',
    managementPath: 'skin/options.html',
    description: 'Learns to stop invisible third-party tracking and sends privacy signals.'
  }),
  Object.freeze({
    key: 'darkreader',
    directory: 'darkreader',
    name: 'Dark Reader',
    version: '4.9.129',
    manifestName: 'Dark Reader',
    manifestSha256: 'e191f6ee7a09dc106d4b0c6437d0d9a3e1600751e96b6ad768f2de1fa40fdafd',
    bundleSha256: 'bb3d9c9b71f15594c6fe70ab5b54a5bfad6fd687232fa69fa387f74c52d00f79',
    managementPath: 'ui/options/index.html',
    description: 'Applies a configurable dark theme to websites without a remote service.'
  })
]);

function isPathInside(parentPath, candidatePath) {
  const relative = path.relative(parentPath, candidatePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function realPathInside(parentPath, candidatePath) {
  const parent = fs.realpathSync(parentPath);
  const candidate = fs.realpathSync(candidatePath);
  if (!isPathInside(parent, candidate)) throw new Error('Extension path escapes the bundled extension directory');
  return candidate;
}

function sha256File(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function sha256Directory(directoryPath) {
  const root = fs.realpathSync(directoryPath);
  const files = [];
  const visit = (current) => {
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((first, second) => {
      if (first.name === second.name) return 0;
      return first.name < second.name ? -1 : 1;
    });
    for (const entry of entries) {
      const target = path.join(current, entry.name);
      if (entry.isSymbolicLink()) throw new Error('Bundled extensions may not contain symbolic links');
      if (entry.isDirectory()) visit(target);
      else if (entry.isFile()) files.push(target);
      else throw new Error('Bundled extensions may contain files and directories only');
    }
  };
  visit(root);

  const hash = createHash('sha256');
  for (const filePath of files) {
    hash.update(path.relative(root, filePath).split(path.sep).join('/'));
    hash.update('\0');
    hash.update(fs.readFileSync(filePath));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function validateExtensionDefinition(rootPath, definition) {
  const root = fs.realpathSync(rootPath);
  const directory = realPathInside(root, path.join(root, definition.directory));
  const manifestPath = realPathInside(directory, path.join(directory, 'manifest.json'));
  if (sha256File(manifestPath) !== definition.manifestSha256) {
    throw new Error(`${definition.name} manifest integrity check failed`);
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    throw new Error(`${definition.name} has an invalid manifest`);
  }
  if (manifest.manifest_version !== 2
    || manifest.version !== definition.version
    || manifest.name !== definition.manifestName) {
    throw new Error(`${definition.name} does not match the pinned bundle metadata`);
  }

  const managementFile = realPathInside(directory, path.join(directory, definition.managementPath));
  if (!fs.statSync(managementFile).isFile()) throw new Error(`${definition.name} management page is unavailable`);
  if (definition.bundleSha256 && sha256Directory(directory) !== definition.bundleSha256) {
    throw new Error(`${definition.name} bundle integrity check failed`);
  }

  return Object.freeze({ ...definition, directory, manifest: Object.freeze({ ...manifest }) });
}

function loadExtensionCatalog(rootPath) {
  if (typeof rootPath !== 'string' || !rootPath) throw new TypeError('A bundled extension root is required');
  return EXTENSION_DEFINITIONS.map((definition) => validateExtensionDefinition(rootPath, definition));
}

function publicCatalogState(status = 'unavailable', detail = '') {
  return EXTENSION_DEFINITIONS.map((extension) => ({
    key: extension.key,
    name: extension.name,
    version: extension.version,
    description: extension.description,
    status,
    detail
  }));
}

module.exports = {
  EXTENSION_DEFINITIONS,
  isPathInside,
  loadExtensionCatalog,
  publicCatalogState,
  sha256Directory,
  sha256File,
  validateExtensionDefinition
};
