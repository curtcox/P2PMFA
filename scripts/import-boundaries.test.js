import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { crossings, readBaseline, screenRules } from './import-boundaries.mjs';

const lint = (file, code) => new Linter().verify(code, screenRules({ 'old.js': ['store.js'] }), { filename: `app/js/screens/${file}` }).length;

describe('screen import boundaries', () => {
  it('has a baseline that matches the code exactly; remove an entry when its screen is fixed', () => {
    expect(readBaseline()).toEqual(crossings());
  });

  it('refuses storage and providers in screens, except exactly what the baseline names', () => {
    const store = "import { a } from '../store.js';", provider = "import { b } from '../providers/http.js';";
    expect(lint('new.js', store)).toBe(1);
    expect(lint('new.js', provider)).toBe(1);
    expect(lint('new.js', "import { c } from '../messages.js';")).toBe(0);
    expect(lint('old.js', store)).toBe(0);
    expect(lint('old.js', provider)).toBe(1);
  });
});
