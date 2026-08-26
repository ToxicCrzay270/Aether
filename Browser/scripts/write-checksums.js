'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const distDirectory = path.join(projectRoot, 'dist');
const { version } = require(path.join(projectRoot, 'package.json'));
const expectedFiles = [
  `Aether-Browser-Portable-${version}-x64.exe`,
  `Aether-Browser-Setup-${version}-x64.exe`
];

for (const filename of expectedFiles) {
  if (!fs.existsSync(path.join(distDirectory, filename))) {
    throw new Error(`Release artifact is missing: ${filename}`);
  }
}

const lines = expectedFiles.map((filename) => {
  const contents = fs.readFileSync(path.join(distDirectory, filename));
  const checksum = createHash('sha256').update(contents).digest('hex');
  return `${checksum} *${filename}`;
});

const checksumPath = path.join(distDirectory, 'SHA256SUMS.txt');
fs.writeFileSync(checksumPath, `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote ${path.relative(projectRoot, checksumPath)} for ${expectedFiles.length} release artifacts.`);
