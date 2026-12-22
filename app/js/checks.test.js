import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importSecret } from './core/protocol.js';

const saved = vi.hoisted(() => ({ pairs: new Map(), history: [], settings: new Map() }));
vi.mock('./store.js', () => ({
  getSetting: async (key) => saved.settings.get(key),
  setSetting: async (key, value) => { saved.settings.set(key, value); },
  addHistory: async (entry) => { saved.history.push({ at: Date.now(), ...entry }); },
  historyFor: async (id) => saved.history.filter((entry) => entry.pairId === id),
  allHistory: async () => saved.history,
  listPairs: async () => [...saved.pairs.values()],
  updatePair: async (id, change) => { saved.pairs.set(id, change(saved.pairs.get(id))); },
}));
const checks = await import('./checks.js');

const NOW = 1_800_000_000;
const CID = `AAAAAABB${'A'.repeat(86)}`;
let me, them;
beforeEach(async () => {
  saved.pairs.clear(); saved.settings.clear(); saved.history.length = 0;
  const secret = await importSecret(new Uint8Array(32).fill(7));
  me = { id: 'p1', name: 'Sam', role: 'a', secret, previous: null, epoch: 0 };
  them = { ...me, role: 'b' };
  saved.pairs.set(me.id, me);
});

describe('words between two paired people', () => {
  it('expects exactly what the other phone shows, and tells the two directions apart', async () => {
    const { words, secondsLeft } = await checks.myWords(them, NOW);
    expect(await checks.expectedWords(me, NOW)).toEqual(words);
    expect(await checks.heardRightWords(me, words, NOW + secondsLeft)).toBe(true);
    expect(await checks.heardRightWords(them, words, NOW)).toBe(false);
  });

  it('answers a special question on the other phone and shows what it is about', async () => {
    const { challenge, expected } = await checks.askQuestion(me, 'money');
    const question = checks.readQuestion(challenge);
    expect(question.kind).toBe('money');
    expect(await checks.answerQuestion(them, question)).toEqual(expected);
    expect(checks.readQuestion(['notaword', 'notaword'])).toBeNull();
    expect(checks.readDocumentQuestion(challenge)).toBeNull();
  });
});

describe('refreshing codes', () => {
  it('moves one step, keeps the old codes, and can go back once', async () => {
    await checks.saveRefresh(await checks.prepareRefresh(me));
    const next = saved.pairs.get('p1');
    expect(next).toMatchObject({ epoch: 1, previous: me.secret });
    expect(saved.history).toMatchObject([{ pairId: 'p1', kind: 'refresh', result: 'verified', drill: false }]);
    await checks.undoRefresh(next);
    expect(saved.pairs.get('p1')).toMatchObject({ epoch: 0, secret: me.secret, previous: null });
    await expect(checks.undoRefresh(saved.pairs.get('p1'))).rejects.toThrow(/no earlier codes/);
  });

  it('does not overwrite a refresh that another tab finished first, and keeps later edits', async () => {
    const first = await checks.prepareRefresh(me), second = await checks.prepareRefresh(me);
    saved.pairs.set('p1', { ...me, name: 'Samuel' });
    await checks.saveRefresh(first);
    expect(saved.pairs.get('p1').name).toBe('Samuel');
    await expect(checks.saveRefresh(second)).rejects.toThrow(/already changed/);
    await expect(checks.undoRefresh(me)).rejects.toThrow(/already changed/);
    expect(saved.pairs.get('p1').epoch).toBe(1);
  });
});

it('names staff in the record only on an office device', async () => {
  vi.stubGlobal('sessionStorage', { getItem: () => 'Jo Park' });
  await checks.recordCheck(me, { kind: 'code', result: 'verified', drill: true });
  saved.settings.set('office', { name: 'Riverside Bank' });
  await checks.recordCheck(me, { kind: 'code', result: 'failed' });
  vi.unstubAllGlobals();
  expect(saved.history[0]).toMatchObject({ drill: true });
  expect(saved.history[0]).not.toHaveProperty('staff');
  expect(saved.history[1]).toMatchObject({ staff: 'Jo Park', drill: false });
  expect(await checks.checkedWithin(1000)).toEqual(new Set(['p1']));
});

it('checks a shared document only against the same address', async () => {
  const { challenge, expected } = await checks.askAboutDocument(me, CID);
  const question = checks.readDocumentQuestion(challenge);
  expect(await checks.answerAboutDocument(them, question, CID)).toEqual(expected);
  await expect(checks.answerAboutDocument(them, question, 'short')).rejects.toThrow();
});
