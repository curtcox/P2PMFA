/**
 * What this app did, in memory only, for a problem report. Nothing here sends or saves anything.
 *
 * Record fixed names and small facts. Never record a key, a name, a circle, who verified whom, or
 * anything typed. An error's message can repeat any of those, so it is left out: the kind of error
 * and the places in the code it passed through say which message it was.
 */
import { Reporter } from '../vendor/subetha-reports/reports.js';
import { SERVICES } from './services.js';

const NO_MESSAGE = 'Left out, because it could hold a name. The places below show which message it was.';
const PLACE = /\/((?:js|vendor)\/[\w./-]+\.js|sw\.js):(\d+):(\d+)/g;
/** Kinds of error that are ordinary answers here: a stop, a refusal, or text that is not a code. */
const ORDINARY = ['Error', 'AbortError', 'NotAllowedError', 'OperationError', 'SyntaxError'];
const MOST_PLACES = 12;

let screen = '/', offer = () => {};
const noted = new WeakSet();

export const reporter = new Reporter({ app: 'P2PMFA', relay: SERVICES.subetha, page: () => screen });

/** Chooses what happens after an unexpected failure. */
export const onUnexpected = (fn) => { offer = fn; };

export const step = (what, detail) => reporter.step(what, detail);

/** `name` is an address in the route table, such as /p/:pair/check, never the pair's own ID. */
export function screenOpened(name) {
  screen = name;
  step('opened a screen', { screen: name });
}

/** The kind of error and where it happened, without its message. */
export function describeError(error) {
  const name = typeof error?.name === 'string' && /^[A-Z][A-Za-z]{1,39}$/.test(error.name) ? error.name : 'Error';
  const stack = typeof error?.stack === 'string' ? error.stack : '';
  const places = [...stack.matchAll(PLACE)].slice(0, MOST_PLACES).map(([, file, line, column]) => `at ${file}:${line}:${column}`);
  return { name, message: NO_MESSAGE, stack: places.join('\n') };
}

/**
 * Keeps a failure, once. `doing` is a fixed name. An unexpected one also offers a report; pass
 * `unexpected` when the caller knows better than the kind of error does.
 */
export function failed(doing, error, { unexpected, ...detail } = {}) {
  if (error !== null && typeof error === 'object') {
    if (noted.has(error)) return;
    noted.add(error);
  }
  const described = describeError(error);
  step('failed', { doing, ...detail });
  reporter.error(described);
  if (described.name !== 'AbortError' && (unexpected ?? !ORDINARY.includes(described.name))) offer();
}
