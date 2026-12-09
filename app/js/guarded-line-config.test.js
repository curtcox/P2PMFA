import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { guardConfig, guardEnvText, guardNewToken, guardNormalizeNumber, guardValidName } from './guarded-line-config.js';

const SYNC = `IS${'c'.repeat(32)}`;
const parseEnv = (text) => Object.fromEntries(text.split('\n').filter((l) => l && !l.startsWith('#'))
  .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"(.*)"$/, '$1')]; }));

describe('guarded-line settings', () => {
  it('normalizes US numbers and refuses others', () => {
    expect(guardNormalizeNumber('(202) 555-0123')).toBe('+12025550123');
    expect(guardNormalizeNumber('1 202.555.0123')).toBe('+12025550123');
    expect(guardNormalizeNumber('+12025550123')).toBe('+12025550123');
    for (const bad of ['', '555-0123', '+442071234567', '(102) 555-0123', '202-555-0123 ext 4', 'call me']) expect(guardNormalizeNumber(bad), bad).toBeNull();
    expect(guardValidName("Mary O'Neil")).toBe(true);
    expect(guardValidName('<b>')).toBe(false);
  });

  it('makes a settings file the Functions accept, quoting names with spaces', () => {
    const token = guardNewToken(webcrypto);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const text = guardEnvText({
      ownerName: 'Grandma Pat', ownerNumber: '+12025550123',
      allow: [{ name: 'Sam', number: '+12025550188' }, { name: 'Aunt Jo', number: '+12025550199' }],
      circle: ['+12025550177'], syncService: SYNC, ttl: 259200, exportToken: token, voice: 'Polly.Matthew',
    });
    expect(text).toContain('OWNER_NAME="Grandma Pat"');
    expect(text).toContain('nothing was sent');
    const env = parseEnv(text);
    const config = guardConfig(env);
    expect(config.ok).toBe(true);
    expect(config.allow).toEqual([{ number: '+12025550188', name: 'Sam' }, { number: '+12025550199', name: 'Aunt Jo' }]);
    expect(config.exportToken).toBe(token);
    expect(config.ttl).toBe(259200);
  });

  it('refuses to make a file the line would reject', () => {
    expect(() => guardEnvText({ ownerName: 'Pat', ownerNumber: '+12025550123', syncService: 'nope' })).toThrow(/SYNC_SERVICE_SID/);
    expect(() => guardEnvText({ ownerName: 'Pat', ownerNumber: '+12025550123', syncService: SYNC, circle: ['+12025550123'] })).toThrow(/OWNER_NUMBER/);
    expect(() => guardEnvText({ ownerName: 'Pat', ownerNumber: '+12025550123', syncService: SYNC, elevenLabsVoiceId: 'bad!' })).toThrow(/ELEVENLABS_VOICE_ID/);
  });

  it('supports ASK_FOR_WORDS and optional ElevenLabs voice settings', () => {
    const text = guardEnvText({
      ownerName: 'Pat', ownerNumber: '+12025550123', syncService: SYNC,
      askForWords: true, elevenLabsVoiceId: 'VoiceId123456',
    });
    expect(text).toContain('ASK_FOR_WORDS=true');
    expect(text).toContain('ELEVENLABS_VOICE_ID=VoiceId123456');
    expect(text).toContain('ELEVENLABS_API_KEY=');
    const baseCfg = guardConfig(parseEnv(text));
    expect(baseCfg.ok).toBe(true);
    expect(baseCfg.askForWords).toBe(true);
    expect(baseCfg.elevenLabsEnabled).toBe(false);

    const activeCfg = guardConfig({ ...parseEnv(text), ELEVENLABS_API_KEY: 'el_test_key_1234567890' });
    expect(activeCfg.ok).toBe(true);
    expect(activeCfg.elevenLabsEnabled).toBe(true);

    expect(guardConfig({ OWNER_NUMBER: '+12025550123', OWNER_NAME: 'Pat', SYNC_SERVICE_SID: SYNC, ELEVENLABS_API_KEY: 'el_test_key_1234567890' }).ok).toBe(false);
    expect(guardConfig({ OWNER_NUMBER: '+12025550123', OWNER_NAME: 'Pat', SYNC_SERVICE_SID: SYNC, ASK_FOR_WORDS: 'maybe' }).ok).toBe(false);
  });

  it('validates H6 physical slow-down webhook settings and fails closed on missing dependencies', () => {
    const token = guardNewToken(webcrypto);
    const text = guardEnvText({
      ownerName: 'Pat', ownerNumber: '+12025550123', syncService: SYNC,
      circle: ['+12025550177'], guardedNumber: '+12025550100', slowdownToken: token,
    });
    expect(text).toContain('GUARDED_NUMBER=+12025550100');
    expect(text).toContain(`SLOWDOWN_TOKEN=${token}`);
    const ok = guardConfig(parseEnv(text));
    expect(ok.ok).toBe(true);
    expect(ok.guardedNumber).toBe('+12025550100');
    expect(ok.slowdownToken).toBe(token);

    expect(guardConfig({ OWNER_NUMBER: '+12025550123', OWNER_NAME: 'Pat', SYNC_SERVICE_SID: SYNC, CIRCLE_NUMBERS: '+12025550177', SLOWDOWN_TOKEN: token }).ok).toBe(false);
    expect(guardConfig({ OWNER_NUMBER: '+12025550123', OWNER_NAME: 'Pat', SYNC_SERVICE_SID: SYNC, GUARDED_NUMBER: '+12025550100', SLOWDOWN_TOKEN: token }).ok).toBe(false);
    expect(guardConfig({ OWNER_NUMBER: '+12025550123', OWNER_NAME: 'Pat', SYNC_SERVICE_SID: SYNC, GUARDED_NUMBER: '+12025550123' }).ok).toBe(false);
  });
});
