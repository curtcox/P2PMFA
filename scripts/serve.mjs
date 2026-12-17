#!/usr/bin/env node
/**
 * Local static server: the app on :8710 and the site on :8711 (separate origins, as in
 * production). Applies each root's _headers so CSP problems show up locally.
 *   node scripts/serve.mjs [appPort] [sitePort]
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};

/** Parses a Cloudflare-style _headers file into { pattern, headers, unset } rules. */
export function parseHeaders(text) {
  const rules = [];
  let current = null;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = { pattern: line.trim(), headers: {}, unset: [] };
      rules.push(current);
    } else if (current && line.trim().startsWith('! ')) {
      current.unset.push(line.trim().slice(2).trim());
    } else if (current) {
      const i = line.indexOf(':');
      current.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return rules;
}

/** Pure static asset resolver matching Wrangler's _headers and *.test.js exclusion. */
export function createStaticHandler(root) {
  const headersFile = join(root, '_headers');
  const rules = existsSync(headersFile) ? parseHeaders(readFileSync(headersFile, 'utf8')) : [];
  const rootNorm = normalize(root);
  return (rawUrl) => {
    const path = decodeURIComponent(new URL(rawUrl, 'http://x').pathname);
    let file = normalize(join(root, path));
    if (!file.startsWith(rootNorm)) return { status: 403, headers: {}, body: '' };
    const blocked = file.endsWith('.test.js') || path.endsWith('/_headers') || path === '/_headers' || path.endsWith('/.assetsignore') || path === '/.assetsignore';
    if (!blocked && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!blocked && !existsSync(file) && !extname(file) && existsSync(`${file}.html`)) file = `${file}.html`;
    const found = !blocked && existsSync(file) && statSync(file).isFile();
    if (!found) file = join(root, '404.html');
    const headers = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
    const ruled = new Set();
    for (const rule of rules) {
      const prefix = rule.pattern.replace(/\*$/, '');
      if (rule.pattern.endsWith('*') ? path.startsWith(prefix) : path === rule.pattern) {
        // Like Cloudflare: a later rule adds to an earlier one's header unless it detaches it with "! Name".
        for (const name of rule.unset) delete headers[name];
        for (const [name, value] of Object.entries(rule.headers)) {
          headers[name] = ruled.has(name) && headers[name] !== undefined ? `${headers[name]}, ${value}` : value;
          ruled.add(name);
        }
      }
    }
    if (!existsSync(file)) return { status: 404, headers, body: 'Not found' };
    return { status: found ? 200 : 404, headers, body: readFileSync(file) };
  };
}

/** Build a server without choosing a port, so local acceptance can own an ephemeral listener. */
export function createStaticServer(root) {
  const handle = createStaticHandler(root);
  return createServer((req, res) => {
    const reply = handle(req.url);
    res.writeHead(reply.status, reply.headers).end(reply.body);
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  for (const [root, port] of [['app', Number(process.argv[2]) || 8710], ['site', Number(process.argv[3]) || 8711]]) {
    createStaticServer(root).listen(port, '127.0.0.1', () => console.log(`${root}/ on http://localhost:${port}`));
  }
}
