/**
 * S10 speakerphone listener (master plan §6.1, H7).
 * Turns call audio into text with on-device speech recognition only and runs the same offline
 * rules as the transcript review. Lines stay in memory; nothing is saved or sent.
 *
 * Browsers such as Chrome send speech to a server by default. This module refuses to listen
 * unless the browser offers the on-device setting (`processLocally`) and accepts it.
 */
import { evaluateTranscript } from './red-flags.js';

export const MAX_LISTEN_LINES = 400;
export const MAX_LINE_CHARS = 500;
export const MAX_LISTEN_MS = 60 * 60 * 1000;
const MAX_RESTARTS = 200;

/** In-memory session: bounded lines and the rules report, with newly raised warnings. */
export function createListenSession() {
  let lines = [];
  let report = evaluateTranscript('');
  let dropped = 0;
  return {
    /** @returns {{report: object, newSignals: object[]}} */
    addLine(raw) {
      const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE_CHARS) : '';
      if (!text) return { report, newSignals: [] };
      lines.push(text);
      if (lines.length > MAX_LISTEN_LINES) {
        dropped += lines.length - MAX_LISTEN_LINES;
        lines = lines.slice(-MAX_LISTEN_LINES);
      }
      const before = new Set([...report.signals, ...report.lossSignals].map((s) => s.id));
      // Warnings already raised stay raised even after their line scrolls out of the window.
      const next = evaluateTranscript(lines.join('\n'));
      const keep = (prev, cur) => [...cur, ...prev.filter((s) => !cur.some((c) => c.id === s.id))];
      const signals = keep(report.signals, next.signals);
      const lossSignals = keep(report.lossSignals, next.lossSignals);
      const level = lossSignals.length ? 'respond' : (signals.length ? 'pause' : 'none');
      report = Object.freeze({ ...next, level, signals: Object.freeze(signals), lossSignals: Object.freeze(lossSignals) });
      const newSignals = [...lossSignals, ...signals].filter((s) => !before.has(s.id));
      return { report, newSignals };
    },
    lines: () => lines.slice(),
    report: () => report,
    dropped: () => dropped,
    clear() {
      lines = [];
      dropped = 0;
      report = evaluateTranscript('');
    },
  };
}

function recognizerClass(scope) {
  const Ctor = scope?.SpeechRecognition || scope?.webkitSpeechRecognition;
  if (typeof Ctor !== 'function' || typeof Ctor.available !== 'function') return null;
  if (!('processLocally' in (Ctor.prototype || {}))) return null;
  return Ctor;
}

/**
 * Whether on-device recognition can run for a language.
 * @returns {Promise<'unsupported'|'unavailable'|'downloadable'|'downloading'|'available'>}
 */
export async function localSpeechStatus(lang, scope = globalThis) {
  const Ctor = recognizerClass(scope);
  if (!Ctor) return 'unsupported';
  try {
    const status = await Ctor.available({ langs: [lang], processLocally: true });
    return ['unavailable', 'downloadable', 'downloading', 'available'].includes(status) ? status : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/** Asks the browser to fetch its on-device language pack. Only call after an explicit tap. */
export async function installLocalSpeech(lang, scope = globalThis) {
  const Ctor = recognizerClass(scope);
  if (!Ctor || typeof Ctor.install !== 'function') return false;
  try {
    return (await Ctor.install({ langs: [lang], processLocally: true })) === true;
  } catch {
    return false;
  }
}

/**
 * Starts on-device recognition. Throws if the browser will not promise on-device processing.
 * Restarts after silence until stop(), the time limit, or too many restarts.
 * @returns {{stop: () => void}}
 */
export function startLocalRecognizer({ lang, onLine, onEnd = () => {}, onError = () => {}, scope = globalThis, now = () => Date.now(), maxMs = MAX_LISTEN_MS }) {
  const Ctor = recognizerClass(scope);
  if (!Ctor) throw new Error('On-device speech recognition is not available in this browser.');
  const startedAt = now();
  let active = true;
  let restarts = 0;
  let rec = null;
  let timer = null;

  const finish = (reason) => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    try { rec?.abort(); } catch { /* Already stopped. */ }
    onEnd(reason);
  };

  const begin = () => {
    rec = new Ctor();
    try {
      rec.processLocally = true;
    } catch { /* Checked below. */ }
    if (rec.processLocally !== true) throw new Error('This browser would not keep speech on this device, so listening stays off.');
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      if (!active) return;
      for (let i = event.resultIndex ?? 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result?.isFinal && result[0]?.transcript) onLine(result[0].transcript);
      }
    };
    rec.onerror = (event) => {
      if (!active) return;
      const code = event?.error || 'unknown';
      if (code === 'no-speech' || code === 'aborted') return;
      onError(code);
      finish(code);
    };
    rec.onend = () => {
      if (!active) return;
      if (now() - startedAt >= maxMs) return finish('time-limit');
      if (++restarts > MAX_RESTARTS) return finish('restart-limit');
      try {
        begin();
      } catch (error) {
        onError(error.message || 'restart-failed');
        finish('restart-failed');
      }
    };
    rec.start();
  };

  begin();
  timer = setTimeout(() => finish('time-limit'), maxMs);
  return { stop: () => finish('stopped'), active: () => active };
}
