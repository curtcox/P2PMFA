/**
 * S8 guarded line: pure call-flow logic for Twilio Functions on the owner's own account.
 * Builds TwiML strings and decides what to do with each transcribed line. No I/O here; the
 * Function adapters in ../functions do the Twilio REST and Sync calls.
 *
 * Bundled with app/js/red-flags.js and app/js/guarded-line-config.js into ../assets/guard.private.js by
 * scripts/build-guarded-line.mjs. Do not reuse names those files define.
 */
import { evaluateTranscript } from '../../app/js/red-flags.js';
import { guardConfig } from '../../app/js/guarded-line-config.js';

export { guardConfig };

export const GUARD_ANNOUNCEMENT = 'This is a guarded line. Calls are screened by an automated assistant and transcribed as text to check for scams. No audio is recorded.';
export const GUARD_MAX_INTRO = 200;
export const GUARD_MAX_LINE = 500;
export const GUARD_SLOWDOWN_COOLDOWN_MS = 10 * 60 * 1000;
const SID = /^CA[0-9a-f]{32}$/;

/** Fixed, non-personal prompts allowed for optional ElevenLabs screening audio. */
export const GUARD_PROMPTS = Object.freeze({
  announcement: GUARD_ANNOUNCEMENT,
  'ask-name': 'Please say your name and why you are calling.',
  'ask-name-words': 'Please say your name, why you are calling, and your code words if you have them.',
  'ask-words': 'Please say your code words and why you are calling.',
  hold: 'Please hold.',
  'not-set-up': 'This line is not set up yet. Goodbye.',
  'screened-wait': 'Thank you. Please hold while I try to reach the person you called.',
  goodbye: 'The person you called cannot take your call now. Please try again later. Goodbye.',
});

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
const prompt = (config, key, base, fallback) => (config.elevenLabsEnabled && base && Object.hasOwn(GUARD_PROMPTS, key)
  ? el('Play', {}, guardEscape(`${base}/speak?k=${key}`))
  : say(config, fallback || GUARD_PROMPTS[key]));
const response = (...children) => `<?xml version="1.0" encoding="UTF-8"?>${el('Response', {}, ...children)}`;

/** Spoken text clean-up: one line, bounded, no control characters. */
export function guardClean(text, max) {
  // eslint-disable-next-line no-control-regex -- strips control characters from caller speech.
  return typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** Checks a Call SID before it is used in a name or URL. */
export const guardSid = (sid) => (typeof sid === 'string' && SID.test(sid) ? sid : null);
export const guardConference = (parentSid) => `gl-${parentSid}`;

/** What the owner hears about who is calling. Caller ID is never treated as proof. */
export function guardCallerLabel(config, from) {
  const known = config.allow.find((a) => a.number === from);
  if (known) return { known: true, text: `Caller ID shows ${known.name}. Caller ID can be faked, so ask for their words before anything else.` };
  return { known: false, text: 'The caller is not in your list.' };
}

/** First TwiML for every call: always the announcement first. */
export function guardIncoming(config, event, base) {
  if (!config.ok) return response(say(config, GUARD_ANNOUNCEMENT), say(config, GUARD_PROMPTS['not-set-up']), el('Hangup'));
  const label = guardCallerLabel(config, event.From);
  const screened = `${base}/screened`;
  if (label.known) {
    if (config.askForWords) {
      return response(
        prompt(config, 'announcement', base),
        el('Gather', { input: 'speech', action: `${screened}?known=1&words=1`, method: 'POST', speechTimeout: 'auto', timeout: '6', actionOnEmptyResult: 'true', language: 'en-US' },
          prompt(config, 'ask-words', base)),
      );
    }
    return response(prompt(config, 'announcement', base), el('Redirect', { method: 'POST' }, guardEscape(`${screened}?known=1`)));
  }
  const askKey = config.askForWords ? 'ask-name-words' : 'ask-name';
  return response(
    prompt(config, 'announcement', base),
    el('Gather', { input: 'speech', action: screened, method: 'POST', speechTimeout: 'auto', timeout: '6', actionOnEmptyResult: 'true', language: 'en-US' },
      prompt(config, askKey, base)),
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
    prompt(config, 'screened-wait', base, `Thank you. Please hold while I try to reach ${config.ownerName}.`),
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
  const wordsHint = config.askForWords ? 'Check any code words they gave against your app or paper sheet before pressing 1.' : '';
  const warn = flags.length ? `Warning sign: ${flags.join('. ')}. Slow down.` : '';
  return response(
    el('Gather', { input: 'dtmf', numDigits: '1', timeout: '8', action: `${base}/owner-accept?parent=${parentSid}`, method: 'POST' },
      say(config, `Guarded line call. ${callerText}`),
      say(config, said),
      wordsHint ? say(config, wordsHint) : null,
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

export const guardHold = (config, base = null) => response(prompt(config, 'hold', base), el('Pause', { length: '15' }));

export const guardGoodbyeCaller = (config, base = null) => response(prompt(config, 'goodbye', base, `${config.ownerName} cannot take your call now. Please try again later. Goodbye.`), el('Hangup'));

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

/** Played to a circle member when the owner triggers their physical slow-down button (H6). */
export const guardSlowdownCircleCall = (config) => response(
  say(config, `This is a slow-down alert for ${config.ownerName}. They pressed their slow-down button and asked you to call them on a number you already have. Goodbye.`),
  el('Hangup'),
);

/** Enforces a 10-minute cooldown between physical slow-down webhook triggers. */
export function guardSlowdownCooldown(lastAtMs, nowMs) {
  if (!Number.isFinite(lastAtMs) || lastAtMs <= 0) return { allowed: true, remainingSeconds: 0 };
  const elapsed = nowMs - lastAtMs;
  if (elapsed >= GUARD_SLOWDOWN_COOLDOWN_MS) return { allowed: true, remainingSeconds: 0 };
  const remainingMs = elapsed < 0 ? GUARD_SLOWDOWN_COOLDOWN_MS : GUARD_SLOWDOWN_COOLDOWN_MS - elapsed;
  return { allowed: false, remainingSeconds: Math.ceil(remainingMs / 1000) };
}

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

/** Constant-time comparison accepting either Basic password or Bearer token. */
export function guardTokenAuthorized(header, token, timingSafeEqual) {
  if (!token || typeof header !== 'string') return false;
  if (header.startsWith('Basic ')) return guardAuthorized(header, token, timingSafeEqual);
  if (!header.startsWith('Bearer ')) return false;
  const presented = Buffer.from(header.slice(7).trim(), 'utf8');
  const expected = Buffer.from(token, 'utf8');
  return presented.length === expected.length && timingSafeEqual(presented, expected);
}

/** Deduplicated list of up to 10 valid recent call SIDs from gl-latest (newest first). */
export function guardRecentSids(docData, nextParent = null) {
  const out = [];
  const add = (value) => {
    const sid = guardSid(value);
    if (sid && !out.includes(sid) && out.length < 10) out.push(sid);
  };
  if (nextParent) add(nextParent);
  if (Array.isArray(docData?.recent)) for (const sid of docData.recent) add(sid);
  if (docData?.parent) add(docData.parent);
  return out;
}

/**
 * S9 server-side review summary for recent calls: runs the same rules as the app and returns
 * counts and signal titles only (never raw transcript lines).
 */
export function guardReviewTranscripts(calls = []) {
  const flaggedCalls = [];
  let level = 'none';
  for (const call of calls) {
    const sid = guardSid(call?.callSid);
    if (!sid) continue;
    const lines = Array.isArray(call.lines) ? call.lines : [];
    const report = evaluateTranscript(lines.join('\n'));
    if (report.level === 'respond') level = 'respond';
    else if (report.level === 'pause' && level === 'none') level = 'pause';
    if (report.level !== 'none') {
      flaggedCalls.push({
        callSid: sid,
        level: report.level,
        lineCount: report.linesScanned,
        flaggedCount: report.findings.length,
        lossSignals: report.lossSignals.map((s) => s.title),
        signals: report.signals.map((s) => s.title),
      });
    }
  }
  const nextStep = level === 'respond'
    ? 'Possible payment or access loss noticed. Open the app get-help steps (#/response) and export the transcript to review on your device.'
    : level === 'pause'
      ? 'Warning signs noticed. Slow down and check with a trusted person before taking any action.'
      : 'No common warning signs matched in recent transcripts.';
  return { ok: true, callsChecked: calls.length, level, flaggedCalls, nextStep };
}
