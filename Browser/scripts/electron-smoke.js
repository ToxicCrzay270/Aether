'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');

const projectRoot = path.resolve(__dirname, '..');
const electronPath = require('electron');
const smokeProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-smoke-'));
const smokeResultPath = path.join(smokeProfile, 'result.json');
const child = spawn(electronPath, ['.', '--disable-gpu', `--user-data-dir=${smokeProfile}`], {
  cwd: projectRoot,
  env: {
    ...process.env,
    AETHER_SMOKE_TEST: '1',
    AETHER_SMOKE_RESULT: smokeResultPath,
    ELECTRON_ENABLE_LOGGING: '1'
  },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true
});

let output = '';
let ready = false;
let cleaned = false;
function cleanupProfile() {
  if (cleaned) return;
  cleaned = true;
  const resolvedProfile = path.resolve(smokeProfile);
  const resolvedTemp = `${path.resolve(os.tmpdir())}${path.sep}`;
  if (resolvedProfile.startsWith(resolvedTemp) && path.basename(resolvedProfile).startsWith('aether-smoke-')) {
    fs.rmSync(resolvedProfile, { recursive: true, force: true });
  }
}
const timeout = setTimeout(() => {
  child.kill();
  cleanupProfile();
  console.error(output);
  console.error('Electron smoke test timed out before the internal surfaces loaded.');
  process.exitCode = 1;
}, 20_000);

for (const stream of [child.stdout, child.stderr]) {
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    output += chunk;
    if (output.includes('AETHER_SMOKE_READY')) ready = true;
  });
}

child.on('error', (error) => {
  clearTimeout(timeout);
  cleanupProfile();
  console.error(error);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  clearTimeout(timeout);
  let result;
  try {
    result = JSON.parse(fs.readFileSync(smokeResultPath, 'utf8'));
  } catch {
    result = null;
  }
  cleanupProfile();
  if (!ready || result?.status !== 'ready' || code !== 0) {
    console.error(output);
    if (result?.message) console.error(result.message);
    console.error(`Electron smoke test failed (code=${code}, signal=${signal || 'none'}).`);
    process.exitCode = 1;
    return;
  }
  console.log('Electron smoke test passed: all aether:// surfaces loaded.');
});
