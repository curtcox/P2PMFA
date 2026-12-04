import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createListenSession,
  installLocalSpeech,
  localSpeechStatus,
  MAX_LINE_CHARS,
  MAX_LISTEN_LINES,
  startLocalRecognizer,
} from './listener.js';

function fakeScope({ status = 'available', keepsLocal = true, hasProp = true } = {}) {
  const instances = [];
  class Fake {
    constructor() {
      instances.push(this);
      this.started = 0;
      this.aborted = 0;
      this._local = false;
    }
    start() { this.started++; }
    abort() { this.aborted++; }
    emit(...texts) {
      this.onresult({ resultIndex: 0, results: texts.map((t) => Object.assign([{ transcript: t }], { isFinal: true })) });
    }
  }
  if (hasProp) {
    Object.defineProperty(Fake.prototype, 'processLocally', {
      get() { return this._local; },
      set(v) { if (keepsLocal) this._local = v; },
    });
  }
  Fake.available = vi.fn(async () => status);
  Fake.install = vi.fn(async () => true);
  return { scope: { SpeechRecognition: Fake }, Fake, instances };
}

afterEach(() => vi.useRealTimers());

describe('listen session', () => {
  it('raises warnings once, keeps them after lines scroll away and bounds memory', () => {
    const s = createListenSession();
    expect(s.addLine('Hi Grandma, how are you?').newSignals).toEqual([]);
    const first = s.addLine('Do not tell anyone. Go buy gift cards and read me the numbers.');
    expect(first.report.level).toBe('pause');
    expect(first.newSignals.map((x) => x.id)).toContain('gift-cards');
    expect(s.addLine('Go buy gift cards now and read me the codes.').newSignals).toEqual([]);
    for (let i = 0; i < MAX_LISTEN_LINES + 5; i++) s.addLine(`ordinary line ${i}`);
    expect(s.lines()).toHaveLength(MAX_LISTEN_LINES);
    expect(s.dropped()).toBeGreaterThan(0);
    expect(s.report().signals.map((x) => x.id)).toContain('gift-cards');
    s.addLine('x'.repeat(MAX_LINE_CHARS * 2));
    expect(s.lines().at(-1)).toHaveLength(MAX_LINE_CHARS);
    s.clear();
    expect(s.lines()).toEqual([]);
    expect(s.report().level).toBe('none');
  });

  it('escalates to respond on signs of a loss', () => {
    const s = createListenSession();
    const { report } = s.addLine('I already wired the money to the safe account like you said.');
    expect(report.level).toBe('respond');
  });

  it('ignores empty input', () => {
    const s = createListenSession();
    expect(s.addLine('   ').newSignals).toEqual([]);
    expect(s.addLine(null).newSignals).toEqual([]);
    expect(s.lines()).toEqual([]);
  });
});

describe('on-device speech', () => {
  it('reports unsupported without the on-device setting and asks only for local processing', async () => {
    expect(await localSpeechStatus('en-US', {})).toBe('unsupported');
    expect(await localSpeechStatus('en-US', fakeScope({ hasProp: false }).scope)).toBe('unsupported');
    const { scope, Fake } = fakeScope({ status: 'downloadable' });
    expect(await localSpeechStatus('en-US', scope)).toBe('downloadable');
    expect(Fake.available).toHaveBeenCalledWith({ langs: ['en-US'], processLocally: true });
    expect(await installLocalSpeech('en-US', scope)).toBe(true);
    expect(Fake.install).toHaveBeenCalledWith({ langs: ['en-US'], processLocally: true });
    expect(await localSpeechStatus('en-US', fakeScope({ status: 'weird' }).scope)).toBe('unavailable');
  });

  it('refuses to start if the browser will not keep speech local', () => {
    const { scope, instances } = fakeScope({ keepsLocal: false });
    expect(() => startLocalRecognizer({ lang: 'en-US', onLine: () => {}, scope })).toThrow(/this device/);
    expect(instances[0].started).toBe(0);
  });

  it('passes final lines, restarts after silence, and stops cleanly', () => {
    const { scope, instances } = fakeScope();
    const lines = [];
    const ends = [];
    const r = startLocalRecognizer({ lang: 'en-US', onLine: (t) => lines.push(t), onEnd: (x) => ends.push(x), scope });
    const rec = instances[0];
    expect(rec.processLocally).toBe(true);
    expect(rec.continuous).toBe(true);
    rec.emit('hello', 'buy gift cards');
    expect(lines).toEqual(['hello', 'buy gift cards']);
    rec.onend();
    expect(instances).toHaveLength(2);
    expect(instances[1].processLocally).toBe(true);
    r.stop();
    expect(ends).toEqual(['stopped']);
    expect(instances[1].aborted).toBe(1);
    instances[1].emit('late');
    instances[1].onend();
    expect(lines).toHaveLength(2);
    expect(instances).toHaveLength(2);
  });

  it('ends on a real error and on the time limit', () => {
    vi.useFakeTimers();
    const a = fakeScope();
    const errors = [];
    const ends = [];
    startLocalRecognizer({ lang: 'en-US', onLine: () => {}, onError: (e) => errors.push(e), onEnd: (e) => ends.push(e), scope: a.scope });
    a.instances[0].onerror({ error: 'no-speech' });
    a.instances[0].onerror({ error: 'not-allowed' });
    expect(errors).toEqual(['not-allowed']);
    expect(ends).toEqual(['not-allowed']);

    const b = fakeScope();
    const ends2 = [];
    startLocalRecognizer({ lang: 'en-US', onLine: () => {}, onEnd: (e) => ends2.push(e), scope: b.scope, maxMs: 1000 });
    vi.advanceTimersByTime(1001);
    expect(ends2).toEqual(['time-limit']);
  });
});
