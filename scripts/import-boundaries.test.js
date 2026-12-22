import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// The real configuration, so a later block that replaces a rule shows up here.
const eslint = new ESLint();
const rules = async (file, code) => (await eslint.lintText(code, { filePath: `app/js/${file}` }))[0].messages.map((m) => m.ruleId);

describe('screen boundaries', () => {
  it('refuses storage, providers and pair secrets in every screen, and allows app modules', async () => {
    expect(await rules('screens/new.js', "import '../store.js';")).toEqual(['no-restricted-imports']);
    expect(await rules('screens/new.js', "export * from '../providers/http.js';")).toEqual(['no-restricted-imports']);
    expect(await rules('screens/new.js', 'export const key = (pair) => pair.secret;')).toEqual(['no-restricted-syntax']);
    expect(await rules('screens/new.js', "import '../pairs.js';")).toEqual([]);
    expect(await rules('pairs.js', "import './store.js';\nexport const key = (pair) => pair.secret;")).toEqual([]);
  });

  it('keeps the rules that apply to all app code', async () => {
    expect(await rules('screens/new.js', "export const d = (p) => (p.role === 'a' ? 'a2b' : 'b2a');")).toEqual(['no-restricted-syntax', 'no-restricted-syntax']);
    expect(await rules('screens/new.js', "export const load = () => fetch('/x');")).toEqual(['no-restricted-globals']);
  });
});
