#!/usr/bin/env node
/**
 * Writes VERSION in app/sw.js: a hash of the path and bytes of every file it caches. Installed
 * copies refetch their files only when VERSION changes, so a stale value would ship old code.
 * Run it after every other generator. `--check` fails if VERSION is out of date (CI).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const WORKER = 'app/sw.js';
const VERSION_LINE = /^const VERSION = '([^']*)';$/m;

/** Asset paths listed in FILES, relative to app/, without './' (the same page as index.html). */
export const cachedFiles = (worker) => [...worker.matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]).filter((path) => path !== './');

/** @param {(path: string) => Uint8Array} read reads one path relative to app/ */
export function cacheVersion(worker, read = (path) => readFileSync(`app/${path}`)) {
  const hash = createHash('sha256');
  for (const path of cachedFiles(worker)) {
    const bytes = read(path);
    hash.update(`${path}\0${bytes.length}\0`).update(bytes);
  }
  return `p2pmfa-app-${hash.digest('hex').slice(0, 16)}`;
}

function main(check) {
  const worker = readFileSync(WORKER, 'utf8');
  const version = cacheVersion(worker), current = VERSION_LINE.exec(worker)?.[1];
  if (current === undefined) throw new Error(`${WORKER} has no VERSION line`);
  if (current === version) console.log(`${WORKER} VERSION matches its cached files.`);
  else if (check) {
    console.error(`${WORKER} VERSION is out of date; run npm run sw:write`);
    return 1;
  } else {
    writeFileSync(WORKER, worker.replace(VERSION_LINE, `const VERSION = '${version}';`));
    console.log(`${WORKER} VERSION is now ${version}.`);
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = main(process.argv.includes('--check'));
