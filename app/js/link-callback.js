/** #r1. return-URL callbacks for #/sign-link (spec/r1-callbacks.md, PRINCIPLES.md §7.8). */
import { callbackResponse, takeCallbackRequest } from '../vendor/fragment-kit/src/core/callbacks.js';

let pending = null;
let pendingError = null;

/**
 * Reads and immediately strips `return`, `state` and `verb` from the URL before anything else (R1.3).
 * Returns `{ error }` when a callback request is malformed or targets an unsupported route or verb.
 */
export function captureLinkCallback({ location = globalThis.location, history = globalThis.history } = {}) {
  const hash = location.hash || '#/';
  let request;
  try {
    request = takeCallbackRequest({ location, history });
  } catch (error) {
    pending = null;
    pendingError = new Error(error.message || 'This return link could not be used.');
    return { error: pendingError };
  }
  if (!request) {
    if (pending && pending.hash !== hash) pending = null;
    if (pendingError) {
      const error = pendingError;
      pendingError = null;
      return { error };
    }
    return null;
  }
  pendingError = null;
  if (!/^#\/sign-link(?:\?|$)/.test(hash)) {
    pending = null;
    pendingError = new Error('Only the signed-link screen supports return links.');
    return { error: pendingError };
  }
  if (request.verb !== null && request.verb !== 'sign') {
    pending = null;
    pendingError = new Error('This return link asks for an operation this app does not support.');
    return { error: pendingError };
  }
  pending = Object.freeze({ hash, request });
  return null;
}

/** Claims the pending callback for `hash`, clearing it so it cannot be reused or survive navigation. */
export function takePendingSignCallback(hash) {
  const current = pending;
  pending = null;
  return current && current.hash === hash ? current.request : null;
}

export function clearPendingSignCallback() {
  pending = null;
  pendingError = null;
}

/** Builds the #r1. return URL after an explicit user action naming `request.origin` (R1.4, R1.5). */
export function buildSignCallbackUrl(request, from, result) {
  return callbackResponse(request, { from, verb: 'sign', result, approved: true });
}
