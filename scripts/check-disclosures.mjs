#!/usr/bin/env node
/**
 * Checks that every network call and remote resource in app/ and site/ is declared in a
 * disclosures/*.json statement, and that each statement's summary is shown where it says.
 * See disclosures/README.md.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ROOTS = ['app', 'site', 'guarded-line'];
const JS_APIS = [
  ['PushManager.subscribe', /\bpushManager\.subscribe\s*\(/],
  ['fetch', /\bfetch\s*\(/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['RTCPeerConnection', /\bRTCPeerConnection\b/],
  ['importScripts', /\bimportScripts\s*\(/],
  // Some browsers send speech to a server by default, so speech recognition must be declared.
  ['SpeechRecognition', /(?<!["'])\b(?:webkit)?SpeechRecognition\b(?!["'])/],
];
const HTML_REMOTE = /<(script|link|img|iframe|form|audio|video|source)\b[^>]*\b(src|href|action)\s*=\s*["']?(https?:)?\/\/([^/"'\s>]+)/gi;

/**
 * Network uses found in one file's text.
 * @returns {{api: string, target: string}[]}
 */
export function scan(path, text) {
  const found = [];
  if (/\.(m?js)$/.test(path)) {
    for (const [api, re] of JS_APIS) if (re.test(text)) found.push({ api, target: null });
  }
  if (/\.html?$/.test(path)) {
    for (const m of text.matchAll(HTML_REMOTE)) found.push({ api: `<${m[1].toLowerCase()} ${m[2].toLowerCase()}>`, target: m[4].toLowerCase() });
    const inline = text.match(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi) || [];
    for (const block of inline) for (const [api, re] of JS_APIS) if (re.test(block)) found.push({ api, target: null });
  }
  return found;
}

/** connect-src hosts from a _headers file (excluding 'self' and 'none'). */
export function connectHosts(text) {
  const m = /connect-src([^;\n]*)/.exec(text);
  if (!m) return [];
  return m[1].trim().split(/\s+/).filter((t) => t && !/^'(self|none)'$/.test(t));
}

/**
 * @param {Map<string,string>} files path -> text
 * @param {object[]} statements
 * @returns {string[]} problems
 */
export function check(files, statements) {
  const problems = [];
  const used = new Set();
  const hosts = new Set(statements.flatMap((s) => s.network.map((n) => n.target)));
  for (const [path, text] of files) {
    const owners = statements.filter((s) => s.files.some((prefix) => path.startsWith(prefix)));
    if (!owners.length) {
      problems.push(`${path} is not covered by any disclosure statement`);
      continue;
    }
    for (const use of scan(path, text)) {
      const entries = owners.flatMap((s) => s.network).filter((n) => n.file === path && n.api === use.api && (!use.target || n.target === use.target));
      if (entries.length) entries.forEach(entry => used.add(entry));
      else problems.push(`${path} uses ${use.api}${use.target ? ` to ${use.target}` : ''} but no statement in disclosures/ declares it`);
    }
    if (path.endsWith('_headers')) {
      for (const host of connectHosts(text)) if (!hosts.has(host)) problems.push(`${path} allows connect-src ${host}, which no statement declares`);
    }
  }
  for (const s of statements) {
    for (const n of s.network) if (!used.has(n)) problems.push(`disclosures/${s.feature}.json declares ${n.api} in ${n.file}, which the code no longer does`);
    for (const key of ['feature', 'title', 'summary', 'shown_on']) if (!s[key]) problems.push(`disclosures/${s.feature}.json is missing ${key}`);
    if (!Array.isArray(s.sends) || !s.sends.length) problems.push(`disclosures/${s.feature}.json must list what it sends (or say "Nothing")`);
    const shown = files.get(s.shown_on);
    if (shown !== undefined && !shown.replace(/\s+/g, ' ').includes(s.summary)) problems.push(`${s.shown_on} does not show the summary of disclosures/${s.feature}.json word for word`);
    if (shown === undefined && s.shown_on) problems.push(`disclosures/${s.feature}.json: ${s.shown_on} does not exist`);
  }
  return problems;
}

function walk(dir, out = new Map()) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'test') continue;
    if (statSync(path).isDirectory()) walk(path, out);
    else if (!/\.test\.js$/.test(name)) out.set(path, readFileSync(path, 'utf8'));
  }
  return out;
}

function main() {
  const files = new Map();
  for (const root of ROOTS) {
    try {
      walk(root, files);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  const statements = readdirSync('disclosures').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join('disclosures', f), 'utf8')));
  const problems = check(files, statements);
  for (const p of problems) console.error(`✗ ${p}`);
  if (!problems.length) console.log(`✓ ${files.size} files checked against ${statements.length} disclosure statements.`);
  return problems.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = main();
