/**
 * S8 guarded-line settings: one set of checks shared by the offline setup screen
 * (app/js/screens/guarded-line.js) and the Twilio Functions (bundled by
 * scripts/build-guarded-line.mjs). US numbers only (owner decision D7). No I/O here.
 */
export const GUARD_DEFAULT_TTL = 24 * 60 * 60;
export const GUARD_MAX_TTL = 7 * 24 * 60 * 60;
export const GUARD_MAX_CIRCLE = 3;
export const GUARD_VOICES = Object.freeze(['Polly.Joanna', 'Polly.Matthew', 'Polly.Kendra', 'Polly.Joey']);
const US_NUMBER = /^\+1[2-9]\d{2}[2-9]\d{6}$/;
const SPOKEN_NAME = /^[A-Za-z][A-Za-z '.-]{0,29}$/;
const ELEVENLABS_VOICE = /^[A-Za-z0-9]{10,40}$/;
const ELEVENLABS_KEY = /^[\x21-\x7e]{16,200}$/;

export const guardValidElevenLabsVoice = (id) => ELEVENLABS_VOICE.test(String(id ?? '').trim());

/** "(202) 555-0123", "202.555.0123", "1 202 555 0123" or "+12025550123" to "+12025550123"; else null. */
export function guardNormalizeNumber(input) {
  const raw = String(input ?? '').trim();
  if (!/^\+?[\d\s().-]+$/.test(raw)) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 10) digits = `1${digits}`;
  const number = `+${digits}`;
  return US_NUMBER.test(number) ? number : null;
}

export const guardValidName = (name) => SPOKEN_NAME.test(String(name ?? '').trim());

/**
 * Reads and validates the Function environment. Fails closed: any problem means the line only
 * plays the announcement and a "not set up" message.
 */
export function guardConfig(env = {}) {
  const errors = [];
  const ownerNumber = String(env.OWNER_NUMBER || '').trim();
  if (!US_NUMBER.test(ownerNumber)) errors.push('OWNER_NUMBER must be a US number like +12025550123.');
  const ownerName = String(env.OWNER_NAME || '').trim();
  if (!SPOKEN_NAME.test(ownerName)) errors.push('OWNER_NAME must be 1-30 letters, spaces, apostrophes, dots or hyphens.');
  const parseList = (raw, key, withNames) => {
    const out = [];
    for (const item of String(raw || '').split(',').map((s) => s.trim()).filter(Boolean)) {
      const [number, name = ''] = item.split('=').map((s) => s.trim());
      if (!US_NUMBER.test(number)) { errors.push(`${key} has an invalid US number: ${number}`); continue; }
      if (withNames && !SPOKEN_NAME.test(name)) { errors.push(`${key} needs a name for ${number}, like ${number}=Mom`); continue; }
      out.push(withNames ? { number, name } : number);
    }
    return out;
  };
  const allow = parseList(env.ALLOW_LIST, 'ALLOW_LIST', true);
  const circle = parseList(env.CIRCLE_NUMBERS, 'CIRCLE_NUMBERS', false).slice(0, 3);
  if (circle.includes(ownerNumber)) errors.push('CIRCLE_NUMBERS must not include OWNER_NUMBER.');
  const syncService = String(env.SYNC_SERVICE_SID || '').trim();
  if (!/^IS[0-9a-f]{32}$/.test(syncService)) errors.push('SYNC_SERVICE_SID must be a Twilio Sync service SID (IS…).');
  const ttlRaw = env.TRANSCRIPT_TTL_SECONDS === undefined || env.TRANSCRIPT_TTL_SECONDS === '' ? GUARD_DEFAULT_TTL : Number(env.TRANSCRIPT_TTL_SECONDS);
  if (!Number.isInteger(ttlRaw) || ttlRaw < 600 || ttlRaw > GUARD_MAX_TTL) errors.push('TRANSCRIPT_TTL_SECONDS must be a whole number from 600 to 604800.');
  const exportToken = String(env.EXPORT_TOKEN || '');
  if (exportToken && exportToken.length < 32) errors.push('EXPORT_TOKEN must be at least 32 characters, or left empty to turn off transcript export.');
  const voice = String(env.SCREEN_VOICE || 'Polly.Joanna');
  if (!/^[A-Za-z]+(?:\.[A-Za-z-]+)?$/.test(voice)) errors.push('SCREEN_VOICE must be a Twilio voice name like Polly.Joanna.');
  const askRaw = String(env.ASK_FOR_WORDS || '').trim().toLowerCase();
  if (askRaw && askRaw !== 'true' && askRaw !== 'false') errors.push('ASK_FOR_WORDS must be true or false (or empty).');
  const askForWords = askRaw === 'true';
  const elevenLabsVoiceId = String(env.ELEVENLABS_VOICE_ID || '').trim();
  if (elevenLabsVoiceId && !ELEVENLABS_VOICE.test(elevenLabsVoiceId)) errors.push('ELEVENLABS_VOICE_ID must be 10-40 letters and digits, or empty.');
  const elevenLabsApiKey = String(env.ELEVENLABS_API_KEY || '').trim();
  if (elevenLabsApiKey && !ELEVENLABS_KEY.test(elevenLabsApiKey)) errors.push('ELEVENLABS_API_KEY must be 16-200 printable characters without spaces, or empty.');
  if (elevenLabsApiKey && !elevenLabsVoiceId) errors.push('ELEVENLABS_VOICE_ID is required when ELEVENLABS_API_KEY is set.');
  const elevenLabsEnabled = Boolean(elevenLabsVoiceId && elevenLabsApiKey && ELEVENLABS_VOICE.test(elevenLabsVoiceId) && ELEVENLABS_KEY.test(elevenLabsApiKey));
  const guardedNumber = String(env.GUARDED_NUMBER || '').trim();
  if (guardedNumber && !US_NUMBER.test(guardedNumber)) errors.push('GUARDED_NUMBER must be a US number like +12025550100, or empty.');
  if (guardedNumber && guardedNumber === ownerNumber) errors.push('GUARDED_NUMBER must be your Twilio number, not OWNER_NUMBER.');
  const slowdownToken = String(env.SLOWDOWN_TOKEN || '');
  if (slowdownToken && slowdownToken.length < 32) errors.push('SLOWDOWN_TOKEN must be at least 32 characters, or left empty to turn off the slow-down button webhook.');
  if (slowdownToken && !guardedNumber) errors.push('GUARDED_NUMBER is required when SLOWDOWN_TOKEN is set.');
  if (slowdownToken && circle.length === 0) errors.push('At least one CIRCLE_NUMBERS entry is required when SLOWDOWN_TOKEN is set.');
  return Object.freeze({
    ok: errors.length === 0,
    errors: Object.freeze(errors),
    ownerNumber,
    ownerName,
    allow: Object.freeze(allow),
    circle: Object.freeze(circle),
    syncService,
    ttl: ttlRaw,
    exportToken: exportToken.length >= 32 ? exportToken : '',
    voice,
    askForWords,
    elevenLabsVoiceId,
    elevenLabsApiKey: elevenLabsEnabled ? elevenLabsApiKey : '',
    elevenLabsEnabled,
    guardedNumber: US_NUMBER.test(guardedNumber) ? guardedNumber : '',
    slowdownToken: slowdownToken.length >= 32 ? slowdownToken : '',
  });
}

/** A random export token: 32 bytes as base64url (43 characters). */
export function guardNewToken(cryptoObj = globalThis.crypto) {
  const bytes = cryptoObj.getRandomValues(new Uint8Array(32));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * The .env text for the Functions, from already-normalized fields. Throws on anything
 * guardConfig would refuse, so a downloaded file is never one the line rejects.
 */
export function guardEnvText({
  ownerName, ownerNumber, allow = [], circle = [], syncService, ttl = GUARD_DEFAULT_TTL,
  exportToken = '', voice = 'Polly.Joanna', askForWords = false, elevenLabsVoiceId = '',
  guardedNumber = '', slowdownToken = '',
}) {
  const env = {
    OWNER_NUMBER: ownerNumber,
    OWNER_NAME: String(ownerName ?? '').trim(),
    ALLOW_LIST: allow.map((a) => `${a.number}=${String(a.name).trim()}`).join(','),
    CIRCLE_NUMBERS: circle.join(','),
    SYNC_SERVICE_SID: String(syncService ?? '').trim(),
    TRANSCRIPT_TTL_SECONDS: String(ttl),
    EXPORT_TOKEN: exportToken,
    SCREEN_VOICE: voice,
    ASK_FOR_WORDS: askForWords ? 'true' : 'false',
    ELEVENLABS_VOICE_ID: String(elevenLabsVoiceId ?? '').trim(),
    GUARDED_NUMBER: String(guardedNumber ?? '').trim(),
    SLOWDOWN_TOKEN: slowdownToken,
  };
  const checked = guardConfig(env);
  if (!checked.ok) throw new Error(checked.errors.join(' '));
  const quote = (v) => (/[\s'#]/.test(v) ? `"${v}"` : v);
  const lines = [
    '# P2PMFA guarded line settings. Made on your device by the app; nothing was sent.',
    '# Keep this file private. Put it in the guarded-line folder as .env, then deploy.',
    ...Object.entries(env).map(([k, v]) => `${k}=${quote(v)}`),
  ];
  if (checked.elevenLabsVoiceId) lines.push('# Paste your own ElevenLabs API key below (never enter it in the web app):', 'ELEVENLABS_API_KEY=');
  lines.push('');
  return lines.join('\n');
}
