import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { DISCLOSURES, FEATURES } from './disclosures.js';
import { createSharingControls } from './sharing.js';

const remote = {
  feature: 'test-alert', summary: 'An agreed alert is sent to your chosen service.',
  panel: { label: 'Test alert', mode: 'off', modes: ['own-account'] },
  sends: [{ what: 'An agreed alert', to: 'Your chosen service', kept: 'Its retention policy', stop: 'Stop all app sharing' }],
  network: [{ api: 'test-only', target: 'test.invalid' }],
};

function fixture({ statements = [remote], storage, record } = {}) {
  const values = new Map();
  storage ||= { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const events = new EventTarget();
  const journal = new Map();
  record ||= vi.fn(async (entry) => journal.set(entry.id, structuredClone(entry)));
  const controls = createSharingControls({ statements, storage, events, record });
  const allow = () => controls.allow('test-alert', 'own-account', controls.state().revision);
  return { controls, storage, values, events, journal, record, allow };
}

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

describe('disclosed sharing controls', () => {
  it('names only real features in app code', () => {
    const used = readdirSync('app/js', { recursive: true }).filter((path) => path.endsWith('.js'))
      .flatMap((path) => [...readFileSync(`app/js/${path}`, 'utf8').matchAll(/\bFEATURES\.(\w+)/g)].map((m) => m[1]));
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter((name) => !(name in FEATURES))).toEqual([]);
  });

  it('starts off and grants online mode only to supported features', async () => {
    const { controls } = fixture({ statements: DISCLOSURES });
    expect(controls.state().stopped).toBe(true);
    const action = vi.fn();
    for (const feature of DISCLOSURES) {
      expect(controls.mode(feature.feature)).toBe(feature.panel.mode);
      await expect(controls.run(feature.feature, action)).rejects.toMatchObject({ name: 'AbortError' });
    }
    for (const feature of DISCLOSURES.filter(item => !item.online)) expect(() => controls.allow(feature.feature, 'own-account', 'initial')).toThrow('no supported online mode');
    controls.allow('circle-alerts', 'own-account', 'initial');
    expect(controls.mode('circle-alerts')).toBe('own-account');
    expect(action).not.toHaveBeenCalled();
    expect(controls.mode('unknown')).toBe('off');
  });

  it('requires supported explicit consent and rejects a stale disclosure screen after a stop', async () => {
    const { controls, allow } = fixture();
    await expect(controls.run('test-alert', vi.fn())).rejects.toMatchObject({ name: 'AbortError' });
    expect(() => controls.allow('test-alert', 'hosted', 'initial')).toThrow('no supported online mode');
    expect(() => controls.allow('missing', 'own-account', 'initial')).toThrow();
    const revision = controls.state().revision;
    controls.stopAll();
    expect(() => controls.allow('test-alert', 'own-account', revision)).toThrow('settings changed');
    allow();
    expect(controls.mode('test-alert')).toBe('own-account');
  });

  it('records the disclosure before dispatch, without the action payload or its result', async () => {
    const { controls, journal, allow } = fixture();
    allow();
    const action = vi.fn(async ({ signal }) => {
      expect(signal.aborted).toBe(false);
      expect([...journal.values()][0].result).toBe('requested');
      return { notes: 'private notes', openingKey: 'secret-key' };
    });
    await expect(controls.run('test-alert', action)).resolves.toEqual({ notes: 'private notes', openingKey: 'secret-key' });
    const [entry] = journal.values();
    expect(entry).toMatchObject({ feature: 'test-alert', mode: 'own-account', result: 'completed', sends: remote.sends });
    expect(JSON.stringify(entry)).not.toMatch(/private notes|secret-key|openingKey/);
    expect(action).toHaveBeenCalledOnce();
  });

  it('stops before dispatch if consent changes while the first journal write is pending', async () => {
    const pending = deferred();
    const record = vi.fn(() => pending.promise);
    const { controls, allow } = fixture({ record });
    allow();
    const action = vi.fn();
    const result = controls.run('test-alert', action);
    controls.stopAll();
    pending.resolve();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(action).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledOnce();
  });

  it('aborts active actions and retains the stop across a reload without resuming old consent', async () => {
    const { controls, storage, journal, allow } = fixture();
    allow();
    const started = deferred();
    const result = controls.run('test-alert', ({ signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      started.resolve();
    }));
    await started.promise;
    controls.stopAll();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect([...journal.values()][0].result).toBe('requested'); // Delivery cannot be recalled.
    const reloaded = fixture({ storage }).controls;
    expect(reloaded.mode('test-alert')).toBe('off');
    expect(reloaded.state().choices).toEqual({});
    expect(() => reloaded.allow('test-alert', 'own-account', 'initial')).toThrow();
  });

  it('rechecks persisted consent even before another tab receives its storage event', async () => {
    const pending = deferred();
    const first = fixture({ record: () => pending.promise });
    first.allow();
    const second = fixture({ storage: first.storage });
    const action = vi.fn();
    const result = first.controls.run('test-alert', action);
    second.controls.stopAll();
    pending.resolve();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(action).not.toHaveBeenCalled();
  });

  it('aborts active actions when a cross-tab stop or storage clear is reported', async () => {
    for (const key of ['p2pmfa-sharing-v1', null]) {
      const first = fixture();
      first.allow();
      const pending = deferred();
      let signal;
      const action = vi.fn((options) => { signal = options.signal; return pending.promise; });
      const result = first.controls.run('test-alert', action);
      await vi.waitFor(() => expect(action).toHaveBeenCalledOnce());
      fixture({ storage: first.storage }).controls.stopAll();
      first.events.dispatchEvent(Object.assign(new Event('storage'), { key }));
      expect(signal.aborted).toBe(true);
      pending.resolve('late result');
      await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    }
  });

  it('stays stopped in memory if saving a stop fails, and reports the failure', async () => {
    const { controls, storage, allow } = fixture();
    allow();
    storage.setItem = () => { throw new Error('Storage full'); };
    expect(controls.stopAll()).toMatchObject({ stopped: true, saved: false });
    expect(controls.mode('test-alert')).toBe('off');
    await expect(controls.run('test-alert', vi.fn())).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('fails closed when reading storage fails or its contents are malformed', async () => {
    for (const raw of ['not json', 'null', '{}', '{"revision":null}', '{"revision":""}']) {
      const { controls } = fixture({ storage: { getItem: () => raw } });
      expect(controls.mode('test-alert')).toBe('off');
    }
    const { controls } = fixture({ storage: { getItem() { throw new Error('Blocked'); } } });
    expect(controls.state()).toMatchObject({ stopped: true, saved: false });
    expect(() => controls.allow('test-alert', 'own-account', 'unavailable')).toThrow();
  });

  it('does not dispatch without a journal and does not retry when saving the outcome fails', async () => {
    const record = vi.fn().mockRejectedValue(new Error('Journal unavailable'));
    const { controls, allow } = fixture({ record });
    allow();
    const action = vi.fn(async () => 'done');
    await expect(controls.run('test-alert', action)).rejects.toThrow('Journal unavailable');
    expect(action).not.toHaveBeenCalled();
    record.mockReset().mockResolvedValueOnce().mockRejectedValueOnce(new Error('Disk full'));
    await expect(controls.run('test-alert', action)).resolves.toBe('done');
    expect(action).toHaveBeenCalledOnce();
  });

  it('marks transport errors unconfirmed because some data may have reached the service', async () => {
    const { controls, journal, allow } = fixture();
    allow();
    await expect(controls.run('test-alert', async () => { throw new Error('Lost response'); })).rejects.toThrow('Lost response');
    expect([...journal.values()][0].result).toBe('unconfirmed');
  });

  it('notifies subscribers and removes subscriptions and event listeners on disposal', () => {
    const { controls, events } = fixture();
    const listener = vi.fn();
    const unsubscribe = controls.subscribe(listener);
    controls.stopAll();
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    controls.stopAll();
    controls.dispose();
    events.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
    expect(listener).not.toHaveBeenCalled();
  });

  it('removes saved consent during a wipe and defaults to sharing off', async () => {
    const { controls, values, allow } = fixture();
    allow();
    controls.forgetConsent();
    expect([...values.keys()]).toEqual(['p2pmfa-sharing-v1']); // Only a stop epoch remains.
    expect(controls.state()).toMatchObject({ stopped: true, choices: {} });
    await expect(controls.run('test-alert', vi.fn())).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('cannot overwrite a concurrent stop with an opt-in write that finishes later', () => {
    const first = fixture();
    const second = fixture({ storage: first.storage });
    const save = first.storage.setItem;
    first.storage.setItem = (key, value) => {
      if (key === 'p2pmfa-sharing-consent-v1') second.controls.stopAll();
      save(key, value);
    };
    expect(first.allow).toThrow('settings changed');
    expect(first.controls.mode('test-alert')).toBe('off');
    expect(second.controls.mode('test-alert')).toBe('off');
  });

  it('keeps stopping when a view subscriber throws', () => {
    const { controls, allow } = fixture();
    allow();
    controls.subscribe(() => { throw new Error('Broken view'); });
    expect(controls.stopAll()).toMatchObject({ stopped: true, saved: true });
  });
});
