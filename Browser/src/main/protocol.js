'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { protocol } = require('electron');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
});

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'none'"
].join('; ');

function registerAetherScheme() {
  protocol.registerSchemesAsPrivileged([{
    scheme: 'aether',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      codeCache: true,
      corsEnabled: false,
      stream: true
    }
  }]);
}

function resolveRoute(url) {
  const parsed = new URL(url);
  const rendererRoot = path.join(__dirname, '..', 'renderer');
  const sharedRoot = path.join(__dirname, '..', 'shared');
  const cleanPath = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
  const basename = path.basename(cleanPath);

  if (parsed.hostname === 'ui') {
    if (cleanPath === 'shared/fuzzy.js') return path.join(sharedRoot, 'fuzzy.js');
    if (['surface.html', 'surface.css', 'surface.js', 'common.css', 'common.js'].includes(basename)) {
      return path.join(rendererRoot, basename);
    }
  }

  if (parsed.hostname === 'newtab') {
    if (!cleanPath) return path.join(rendererRoot, 'newtab.html');
    if (['newtab.html', 'newtab.css', 'newtab.js', 'common.css', 'common.js'].includes(basename)) {
      return path.join(rendererRoot, basename);
    }
  }

  if (parsed.hostname === 'settings') {
    if (!cleanPath) return path.join(rendererRoot, 'settings.html');
    if (['settings.html', 'settings.css', 'settings.js', 'common.css', 'common.js'].includes(basename)) {
      return path.join(rendererRoot, basename);
    }
  }

  if (parsed.hostname === 'shared' && basename === 'fuzzy.js') return path.join(sharedRoot, 'fuzzy.js');
  return null;
}

function installAetherProtocol(targetProtocol = protocol) {
  targetProtocol.handle('aether', async (request) => {
    const referrer = request.referrer || '';
    if (referrer && !referrer.startsWith('aether://')) {
      return new Response('Forbidden', { status: 403 });
    }

    const filePath = resolveRoute(request.url);
    if (!filePath) return new Response('Not found', { status: 404 });

    try {
      const body = await fs.readFile(filePath);
      const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      return new Response(body, {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
          'Content-Security-Policy': CSP,
          'Content-Type': contentType,
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=()',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    } catch (error) {
      const status = error.code === 'ENOENT' ? 404 : 500;
      return new Response(status === 404 ? 'Not found' : 'Internal error', { status });
    }
  });
}

module.exports = { installAetherProtocol, registerAetherScheme, resolveRoute };
