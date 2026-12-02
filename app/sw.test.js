import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const SKIP = /(\.test\.js|^_headers|^\.assetsignore|^sw\.js|VENDOR\.json)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (!SKIP.test(name)) out.push(relative(ROOT, path));
  }
  return out;
}

describe('service worker', () => {
  it('caches every app file so the app works offline', () => {
    const listed = [...readFileSync(join(ROOT, 'sw.js'), 'utf8').matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]).filter((f) => f !== './');
    expect(listed.sort()).toEqual(walk(ROOT).sort());
  });
});
