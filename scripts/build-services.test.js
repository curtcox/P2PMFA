import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVICES, audience, audiences } from '../app/js/services.js';
import { applyHeaders, applyIndex, applyManifest, originProblems, replaceHost, undisclosed } from './build-services.mjs';

const fork = Object.fromEntries(Object.keys(SERVICES).map(name => [name, `https://${name}.example`]));
const read = path => readFileSync(path, 'utf8');
const walk = dir => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});

describe('service origins', () => {
  it('are named in one module only', () => {
    // The generated disclosure statements are text for people, not destinations.
    const skip = /(\.test\.js|services\.js|disclosures-(online|local)\.js)$/;
    const hosts = new RegExp(Object.values(SERVICES).map(o => new URL(o).host.replaceAll('.', '\\.')).join('|'));
    const phase2 = walk('scripts').filter(path => /\/phase2-[^/]*\.mjs$/.test(path));
    expect(phase2.length).toBeGreaterThan(20);
    const named = [...walk('app/js'), ...phase2].filter(path => !skip.test(path) && hosts.test(read(path)));
    expect(named).toEqual([]);
  });

  it('give DBA audiences from the same hosts', () => {
    expect(audience('subetha')).toBe('subetha.us');
    expect(audiences('hashbin', 'dba')).toBe('["hashbin.org","devicebasedauth.org"]');
  });

  it('move the content policy and the frame with a fork', () => {
    const headers = applyHeaders(read('app/_headers'), fork);
    expect(headers).toContain("connect-src 'self' hashbin.example content.example subetha.example;");
    expect(headers).toContain('frame-src https://dba.example;');
    expect(applyHeaders(headers, SERVICES)).toBe(read('app/_headers'));
    const index = applyIndex(read('app/index.html'), fork);
    expect(index).toContain('<iframe src="https://dba.example/frame/v1.6/"');
    expect(applyIndex(index, SERVICES)).toBe(read('app/index.html'));
    const manifest = applyManifest(read('app/.well-known/256t-app.json'), fork);
    expect(JSON.parse(manifest).origin).toBe('https://app.example');
    expect(JSON.parse(manifest).links.docs).toBe('https://site.example/');
    expect(applyManifest(manifest, SERVICES)).toBe(read('app/.well-known/256t-app.json'));
  });

  it('replace only whole host names', () => {
    const text = 'https://app.p2pmfa.org/ p2pmfa.org. www.p2pmfa.org p2pmfa.org.example my-p2pmfa.org';
    expect(replaceHost(text, 'p2pmfa.org', 'x.example')).toBe('https://app.p2pmfa.org/ x.example. www.p2pmfa.org p2pmfa.org.example my-p2pmfa.org');
  });

  it('must be exact https origins that a statement names', () => {
    expect(originProblems(SERVICES)).toEqual([]);
    for (const bad of ['http://x.example', 'https://x.example/', 'https://x.example/path', 'https://u:p@x.example', 'x.example']) {
      expect(originProblems({ dba: bad }), bad).toHaveLength(1);
    }
    expect(undisclosed(fork, [{ network: [{ target: 'dba.example' }], sends: [{ to: 'my-cronly.example and (subetha.example).' }] }]).map(p => /\((\w+)\)/.exec(p)[1])).toEqual(['cronly', 'hashbin', 'content']);
  });
});
