#!/usr/bin/env node
/**
 * Keeps the static files that cannot import app/js/services.js in step with it: the
 * Content-Security-Policy in app/_headers, the DBA frame address in app/index.html, the routes in
 * wrangler.app.toml and wrangler.site.toml, and this copy's own addresses in the site pages.
 *
 *   node scripts/build-services.mjs           rewrite them
 *   node scripts/build-services.mjs --check   fail if one differs, an origin is not exact, or a
 *                                             service is missing from disclosures/
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SERVICES } from '../app/js/services.js';

/** This copy's own addresses, which are not services that receive anything. */
const OWN = ['site', 'app'];
/** Services the page itself calls; the others are reached only through the DBA frame or a link. */
const CONNECT = ['hashbin', 'content', 'subetha'];

export function originProblems(services) {
  return Object.entries(services).flatMap(([name, value]) => {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && url.origin === value) return [];
    } catch { /* Reported below. */ }
    return [`${name} must be an https origin with no path or trailing slash, not ${value}`];
  });
}

/** Every service that can receive something must be named in a privacy statement. */
export function undisclosed(services, statements) {
  // The DBA frame, not this app, calls some services. Those are named in who receives the data.
  const targets = new Set(statements.flatMap(s => s.network.map(n => n.target)));
  const recipients = statements.flatMap(s => s.sends.map(entry => entry.to)).join('\n');
  const named = host => targets.has(host) || replaceHost(recipients, host, '') !== recipients;
  return Object.entries(services).filter(([name, origin]) => !OWN.includes(name) && !named(new URL(origin).host))
    .map(([name, origin]) => `No statement in disclosures/ names ${new URL(origin).host} (${name}) as a target or recipient; review what it receives`);
}

const replaceOnce = (text, pattern, value, what) => {
  if ([...text.matchAll(new RegExp(pattern, 'g'))].length !== 1) throw new Error(`Expected exactly one ${what}`);
  return text.replace(pattern, () => value);
};

export function applyHeaders(text, services) {
  const hosts = CONNECT.map(name => new URL(services[name]).host).join(' ');
  return replaceOnce(replaceOnce(text, /connect-src [^;\n]*/, `connect-src 'self' ${hosts}`, 'connect-src'),
    /frame-src [^;\n]*/, `frame-src ${services.dba}`, 'frame-src');
}

export const applyIndex = (text, services) =>
  replaceOnce(text, /<iframe src="https:\/\/[^/"]+\//, `<iframe src="${services.dba}/`, 'DBA frame');

export function applyManifest(text, services) {
  const manifest = JSON.parse(text);
  manifest.origin = services.app;
  if (manifest.links && Object.hasOwn(manifest.links, 'docs')) manifest.links.docs = `${services.site}/`;
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

const ROUTE = /pattern = "([^"]+)"/;
/** Replaces a whole host name, never part of a longer one. */
export const replaceHost = (text, from, to) =>
  text.replace(new RegExp(`(?<![\\w.-])${from.replaceAll('.', '\\.')}(?![\\w-]|\\.\\w)`, 'g'), () => to);

const pages = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? pages(`${dir}/${entry.name}`) : entry.name.endsWith('.html') ? [`${dir}/${entry.name}`] : []);

/** The routes say which addresses the site pages name now. */
function files() {
  const changes = OWN.map(name => {
    const path = `wrangler.${name}.toml`;
    return { path, from: ROUTE.exec(readFileSync(path, 'utf8'))[1], to: new URL(SERVICES[name]).host };
  });
  return [['app/_headers', applyHeaders], ['app/index.html', applyIndex], ['app/.well-known/256t-app.json', applyManifest],
    ...pages('site').map(path => [path, text => changes.reduce((t, c) => replaceHost(t, c.from, c.to), text)]),
    ...changes.map(c => [c.path, text => replaceOnce(text, ROUTE, `pattern = "${c.to}"`, 'route')])];
}

function main(check) {
  const problems = originProblems(SERVICES);
  if (check && !problems.length) {
    problems.push(...undisclosed(SERVICES, readdirSync('disclosures').filter(f => f.endsWith('.json'))
      .map(f => JSON.parse(readFileSync(`disclosures/${f}`, 'utf8')))));
  }
  const targets = originProblems(SERVICES).length ? [] : files();
  for (const [path, apply] of targets) {
    const before = readFileSync(path, 'utf8'), after = apply(before, SERVICES);
    if (before === after) continue;
    if (check) problems.push(`${path} does not match app/js/services.js; run npm run services:write`);
    else writeFileSync(path, after);
  }
  for (const problem of problems) console.error(`✗ ${problem}`);
  if (!problems.length) console.log(`✓ ${targets.length} static files match app/js/services.js.`);
  return problems.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = main(process.argv[2] === '--check');
