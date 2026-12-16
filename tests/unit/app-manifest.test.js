import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appManifestUrl, parseAppManifest } from 'fragment-kit/core/apps.js';
import { SERVICES } from '../../app/js/services.js';
import { createStaticHandler } from '../../scripts/serve.mjs';

describe('capability manifest (/.well-known/256t-app.json)', () => {
  it('conforms to spec/256t-app.md and matches this copy’s configured origin', () => {
    const raw = readFileSync('app/.well-known/256t-app.json', 'utf8');
    const url = `${SERVICES.app}/.well-known/256t-app.json`;
    const manifest = parseAppManifest(raw, url);
    expect(manifest.format).toBe('256t-app');
    expect(manifest.version).toBe(1);
    expect(manifest.origin).toBe(SERVICES.app);
    expect(manifest.path).toBe('/');
    expect(appManifestUrl(manifest)).toBe(url);
  });

  it('is served as JSON with CORS and cross-origin resource headers', () => {
    const reply = createStaticHandler('app')('/.well-known/256t-app.json');
    expect(reply.status).toBe(200);
    expect(reply.headers['Content-Type']).toBe('application/json');
    expect(reply.headers['Access-Control-Allow-Origin']).toBe('*');
    expect(reply.headers['Cross-Origin-Resource-Policy']).toBe('cross-origin');
    const manifest = parseAppManifest(reply.body, `${SERVICES.app}/.well-known/256t-app.json`);
    expect(manifest.name).toBe('P2PMFA');
  });
});
