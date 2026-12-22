import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROUTES, findRoute } from './routes.js';

const ID = '0123456789abcdef'.repeat(2);
const documented = readFileSync('docs/links.md', 'utf8').split('\n').filter((line) => line.startsWith('| `#/')).map((line) => ({
  line, hashes: [...line.split('|')[1].matchAll(/`(#[^`]*)`/g)].map((m) => m[1].replace('<32-hex-pair-id>', ID)),
}));

describe('route table', () => {
  it('opens every route in docs/links.md and says which work before setup', () => {
    expect(documented.length).toBeGreaterThan(8);
    for (const { line, hashes } of documented) for (const hash of hashes) {
      expect(findRoute(hash), hash).not.toBeNull();
      expect(findRoute(hash).setupFree, hash).toBe(line.includes('Works before setup'));
    }
  });

  it('opens every panel route in the disclosure statements', () => {
    const statements = readdirSync('disclosures').filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(`disclosures/${name}`, 'utf8')));
    const panels = statements.filter((statement) => statement.panel);
    expect(panels.length).toBeGreaterThan(10);
    for (const { feature, panel } of panels) expect(findRoute(panel.route), `${feature} ${panel.route}`).not.toBeNull();
  });

  it('matches whole addresses only, and keeps saved-person routes behind setup', () => {
    for (const hash of ['', '#', '#/nowhere', '#/about/', '#/about?x=1', `#/p/${ID.toUpperCase()}`, `#/p/${ID}0`, `x#/p/${ID}`]) expect(findRoute(hash), hash).toBeNull();
    for (const entry of ROUTES) if (entry.pattern.source.includes('{32}')) expect(entry.setupFree, entry.pattern.source).toBe(false);
    expect(findRoute(`#/p/${ID}/check?drill`).setupFree).toBe(false);
  });
});
