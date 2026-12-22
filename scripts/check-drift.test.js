import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { missingFrom, namedByHand, unpaired } from './check-drift.mjs';

describe('drift checks', () => {
  it('find a generator with no check, or one that runs another script', () => {
    const write = 'node scripts/a.mjs';
    expect(unpaired({ 'a:write': write, 'check:a': `${write} --check`, 'v:write': 'node scripts/v.mjs --write', v: 'node scripts/v.mjs --check' })).toEqual([]);
    expect(unpaired({ 'a:write': write, 'b:write': 'node scripts/b.mjs', 'check:b': 'node scripts/c.mjs' })).toEqual(['a:write', 'b:write']);
  });

  it('find a check that is missing from CI, preflight or the guide', () => {
    const all = ['lint', 'vectors', 'check:a'];
    const everywhere = {
      scripts: { 'check:a': '' }, ci: `${all.map((n) => `run: npm run ${n}\n`).join('')}run: npm test\n`,
      preflight: [...all, 'test'].map((n) => `'${n}',`).join(''), guide: `${all.map((n) => `\`npm run ${n}\``).join('')}\`npm test\``,
    };
    expect(missingFrom(everywhere)).toEqual([]);
    expect(missingFrom({ ...everywhere, preflight: '', scripts: { 'check:a': '', 'check:ab': '' } })).toHaveLength(7);
  });

  it('find features and routes named in a generator', () => {
    const features = ['circle-alerts', 'limits'];
    expect(namedByHand("['circle-alerts'].includes(x); go('#/about'); summary('circle-alerts'); f('limits')", features)).toEqual(['circle-alerts', '#/about']);
  });

  it('would have caught the list found in the 2026-12-20 review', () => {
    const old = "const online = mode === 'off' && ['circle-alerts', 'background-alerts', 'practice-publish', 'evidence-publish', 'reminders', 'account-circle'].includes(statement.feature)";
    expect(namedByHand(old, ['circle-alerts', 'background-alerts', 'practice-publish', 'evidence-publish', 'reminders', 'account-circle'])).toHaveLength(5);
  });

  it('pass on this repository', () => {
    expect(execFileSync(process.execPath, ['scripts/check-drift.mjs'], { encoding: 'utf8' })).toContain('agree');
  });
});
