/**
 * S8 guarded line: pure call-flow logic for Twilio Functions on the owner's own account.
 * Builds TwiML strings and decides what to do with each transcribed line. No I/O here; the
 * Function adapters in ../functions do the Twilio REST and Sync calls.
 *
 * Bundled with app/js/red-flags.js into ../assets/guard.private.js by
 * scripts/build-guarded-line.mjs. Do not reuse names that red-flags.js defines.
 */
import { evaluateTranscript } from '../../app/js/red-flags.js';

export const GUARD_ANNOUNCEMENT = 'This is a guarded line. Calls are screened by an automated assistant and transcribed as text to check for scams. No audio is recorded.';
export const GUARD_MAX_INTRO = 200;
export const GUARD_MAX_LINE = 500;
export const GUARD_DEFAULT_TTL = 24 * 60 * 60;
export const GUARD_MAX_TTL = 7 * 24 * 60 * 60;
const US_NUMBER = /^\+1[2-9]\d{2}[2-9]\d{6}$/;
const SPOKEN_NAME = /^[A-Za-z][A-Za-z '.-]{0,29}$/;
const SID = /^CA[0-9a-f]{32}$/;

/** XML text and attribute escaping for TwiML. */
export function guardEscape(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

function el(name, attrs = {}, ...children) {
  const a = Object.entries(attrs).filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => ` ${k}="${guardEscape(v)}"`).join('');
  const body = children.flat().filter((c) => c !== null && c !== undefined && c !== false).join('');
  return body ? `<${name}${a}>${body}</${name}>` : `<${name}${a}/>`;
}

const say = (config, text) => el('Say', { voice: config.voice, language: 'en-US' }, guardEscape(text));
const response = (...children) => `<?xml version="1.0" encoding="UTF-8"?>${el('Response', {}, ...children)}`;

/** Spoken text clean-up: one line, bounded, no control characters. */
export function guardClean(text, max) {
  // eslint-disable-next-line no-control-regex -- strips control characters from caller speech.
  return typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** Checks a Call SID before it is used in a name or URL. */
export const guardSid = (sid) => (typeof sid === 'string' && SID.test(sid) ? sid : null);
export const guardConference = (parentSid) => `gl-${parentSid}`;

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
  });
}

/** What the owner hears about who is calling. Caller ID is never treated as proof. */
export function guardCallerLabel(config, from) {
  const known = config.allow.find((a) => a.number === from);
  if (known) return { known: true, text: `Caller ID shows ${known.name}. Caller ID can be faked, so ask for their words before anything else.` };
  return { known: false, text: 'The caller is not in your list.' };
}

/** First TwiML for every call: always the announcement first. */
export function guardIncoming(config, event, base) {
  if (!config.ok) return response(say(config, GUARD_ANNOUNCEMENT), say(config, 'This line is not set up yet. Goodbye.'), el('Hangup'));
  const label = guardCallerLabel(config, event.From);
  const screened = `${base}/screened`;
  if (label.known) {
    return response(say(config, GUARD_ANNOUNCEMENT), el('Redirect', { method: 'POST' }, guardEscape(`${screened}?known=1`)));
  }
  return response(
    say(config, GUARD_ANNOUNCEMENT),
    el('Gather', { input: 'speech', action: screened, method: 'POST', speechTimeout: 'auto', timeout: '6', actionOnEmptyResult: 'true', language: 'en-US' },
      say(config, 'Please say your name and why you are calling.')),
  );
}

/** Rules on the caller's introduction. */
export function guardIntroFlags(intro) {
  const report = evaluateTranscript(intro);
  return [...report.lossSignals, ...report.signals].map((s) => s.title);
}

/** After screening: start text transcription and wait in the call's own conference. */
export function guardScreened(config, parentSid, base) {
  return response(
    el('Start', {},
      el('Transcription', {
        statusCallbackUrl: `${base}/transcript`,
        statusCallbackMethod: 'POST',
        track: 'both_tracks',
        inboundTrackLabel: 'caller',
        outboundTrackLabel: 'your side',
        partialResults: 'false',
        languageCode: 'en-US',
      })),
    say(config, `Thank you. Please hold while I try to reach ${config.ownerName}.`),
    el('Dial', {},
      el('Conference', {
        startConferenceOnEnter: 'false',
        endConferenceOnExit: 'true',
        beep: 'true',
        waitUrl: `${base}/hold`,
        waitMethod: 'POST',
      }, guardEscape(guardConference(parentSid)))),
  );
}

/** Played to the owner when they answer: who, what they said, any warning, then a choice. */
export function guardWhisper(config, { callerText, intro, flags }, parentSid, base) {
  const said = intro ? `They said: ${intro}.` : 'They did not say who they are.';
  const warn = flags.length ? `Warning sign: ${flags.join('. ')}. Slow down.` : '';
  return response(
    el('Gather', { input: 'dtmf', numDigits: '1', timeout: '8', action: `${base}/owner-accept?parent=${parentSid}`, method: 'POST' },
      say(config, `Guarded line call. ${callerText}`),
      say(config, said),
      warn ? say(config, warn) : null,
      say(config, 'Press 1 to talk to them. Press 2 to send them away.')),
    say(config, 'No choice was made. The caller will be told you are not available. Goodbye.'),
    el('Hangup'),
  );
}

/** Owner leg joins the conference. Owner leaving is handled by the status callback. */
export function guardOwnerJoin(config, parentSid, reminder = true) {
  return response(
    reminder ? say(config, 'Connecting. Ask for their words before anything else. If they ask for money, a code or a secret, hang up and call back on a number you already have.') : null,
    el('Dial', {},
      el('Conference', { startConferenceOnEnter: 'true', endConferenceOnExit: 'false', beep: 'true' }, guardEscape(guardConference(parentSid)))),
  );
}

export const guardHold = (config) => response(say(config, 'Please hold.'), el('Pause', { length: '15' }));

export const guardGoodbyeCaller = (config) => response(say(config, `${config.ownerName} cannot take your call now. Please try again later. Goodbye.`), el('Hangup'));

export const guardGoodbyeOwner = (config, text) => response(say(config, text), el('Hangup'));

/** Played to the owner, out of the caller's hearing, when the rules flag something. */
export function guardOwnerWarning(config, { titles, respond }, parentSid, base) {
  const first = respond
    ? 'Warning. It sounds like money or a code may already have been shared. After this call, open the get-help steps in your app.'
    : `Warning. The screener heard: ${titles.join('. ')}.`;
  return response(
    el('Gather', { input: 'dtmf', numDigits: '1', timeout: '10', action: `${base}/owner-resume?parent=${parentSid}`, method: 'POST' },
      say(config, first),
      say(config, 'The caller is on hold and cannot hear you. A real emergency will still be real in ten minutes.'),
      say(config, 'Press 1 to go back to the caller. Press 2, or hang up, to end the call. You can call them back on a number you already have.')),
    say(config, 'Ending the call. Goodbye.'),
    el('Hangup'),
  );
}

/** Call to a circle member when the rules flag a call in progress. */
export function guardCircleCall(config, parentSid, base) {
  return response(
    el('Gather', { input: 'dtmf', numDigits: '1', timeout: '10', action: `${base}/circle-join?parent=${parentSid}`, method: 'POST' },
      say(config, `This is the guarded line for ${config.ownerName}. A possible scam call is happening right now.`),
      say(config, `Press 1 to join the call. Everyone will hear a tone when you join. Or hang up and call ${config.ownerName} on a number you already have.`)),
    say(config, 'Goodbye.'),
    el('Hangup'),
  );
}

export const guardCircleJoin = (config, parentSid) => response(
  say(config, 'Joining. Speak calmly. You can suggest hanging up and calling back.'),
  el('Dial', {}, el('Conference', { startConferenceOnEnter: 'true', endConferenceOnExit: 'false', beep: 'true' }, guardEscape(guardConference(parentSid)))),
);

/** Parses one real-time transcription callback. Returns null for events to ignore. */
export function guardTranscriptLine(event) {
  if (event.TranscriptionEvent !== 'transcription-content' || String(event.Final) !== 'true') return null;
  let data;
  try {
    data = JSON.parse(event.TranscriptionData || '{}');
  } catch {
    return null;
  }
  const text = guardClean(data.transcript, GUARD_MAX_LINE);
  if (!text) return null;
  const speaker = event.Track === 'inbound_track' ? 'caller' : 'your side';
  return { speaker, text };
}

/**
 * Applies the rules to a new line with the previous one, against the call's saved state.
 * @param {{flagged: string[], prev: string}} state
 * @returns {{state: object, newTitles: string[], respond: boolean}}
 */
export function guardDecide(state, line) {
  const prev = typeof state.prev === 'string' ? state.prev : '';
  const report = evaluateTranscript(prev ? `${prev}\n${line}` : line);
  const flagged = new Set(Array.isArray(state.flagged) ? state.flagged : []);
  const fresh = [...report.lossSignals, ...report.signals].filter((s) => !flagged.has(s.id));
  for (const s of fresh) flagged.add(s.id);
  return {
    state: { ...state, flagged: [...flagged], prev: line },
    newTitles: fresh.map((s) => s.title),
    respond: fresh.some((s) => s.source === 'loss'),
  };
}

/** Constant-time comparison of a Basic-auth password to the export token. */
export function guardAuthorized(header, token, timingSafeEqual) {
  if (!token || typeof header !== 'string' || !header.startsWith('Basic ')) return false;
  let decoded;
  try {
    decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  } catch {
    return false;
  }
  const password = Buffer.from(decoded.slice(decoded.indexOf(':') + 1), 'utf8');
  const expected = Buffer.from(token, 'utf8');
  return password.length === expected.length && timingSafeEqual(password, expected);
}
