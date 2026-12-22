import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cachedFiles, cacheVersion } from './build-sw-version.mjs';

const worker = "const FILES = [\n  './',\n  'a.js',\n  'b.js',\n];\n";
const version = (files, text = worker) => cacheVersion(text, (path) => Buffer.from(files[path]));

describe('service worker cache version', () => {
  it('changes when a cached file or the list changes, and only then', () => {
    const base = version({ 'a.js': 'one', 'b.js': 'two' });
    expect(base).toMatch(/^p2pmfa-app-[0-9a-f]{16}$/);
    expect(version({ 'a.js': 'one', 'b.js': 'two' })).toBe(base);
    expect(version({ 'a.js': 'one', 'b.js': 'two!' })).not.toBe(base);
    expect(version({ 'a.js': 'onet', 'b.js': 'wo' })).not.toBe(base);
    expect(version({ 'a.js': 'one' }, worker.replace("  'b.js',\n", ''))).not.toBe(base);
  });

  it('reads the real list', () => {
    expect(cachedFiles(readFileSync('app/sw.js', 'utf8')).length).toBeGreaterThan(80);
  });
});
