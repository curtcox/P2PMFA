/** Opt-in data-flow gate. No transport or credentials live here. See docs/sharing.md. */
import { DISCLOSURES } from './disclosures.js';
import { clearSharingHistory, recordSharing, sharingHistory } from './store.js';

/** The local list of what this app sent, newest first. */
export { clearSharingHistory, sharingHistory };

const KEY = 'p2pmfa-sharing-v1';
const CONSENT_KEY = 'p2pmfa-sharing-consent-v1';
const REMOTE_MODES = ['own-account', 'hosted'];
const stopped = (revision = 'initial', saved = true) => ({ revision, saved, stopped: true, choices: {} });
const cancelled = () => new DOMException('Sharing is stopped. Nothing more will be sent by this action.', 'AbortError');

export function createSharingControls({ statements, storage, events, record, uuid = () => crypto.randomUUID() }) {
  const features = new Map(statements.map((statement) => [statement.feature, statement]));
  const active = new Set();
  const listeners = new Set();
  let localStop = null;

  function state() {
    if (localStop) return localStop;
    try {
      const rawStop = storage.getItem(KEY);
      const value = rawStop === null ? { revision: 'initial' } : JSON.parse(rawStop);
      if (!value || typeof value.revision !== 'string' || !value.revision) return stopped('invalid', false);
      const consent = JSON.parse(storage.getItem(CONSENT_KEY));
      const choices = {};
      if (consent && !Array.isArray(consent) && typeof consent === 'object') {
        for (const [id, choice] of Object.entries(consent)) {
          const feature = features.get(id);
          if (choice?.revision === value.revision && REMOTE_MODES.includes(choice.mode) &&
              feature?.panel.mode !== 'device' && feature?.panel.modes?.includes(choice.mode)) choices[id] = choice.mode;
        }
      }
      return { revision: value.revision, saved: true, stopped: !Object.keys(choices).length, choices };
    } catch { return stopped('unavailable', false); }
  }

  function mode(featureId, snapshot = state()) {
    const feature = features.get(featureId);
    if (!feature) return 'off';
    // Local functions continue working even when all disclosure is stopped.
    if (feature.panel.mode === 'device') return 'device';
    const choice = snapshot.choices[featureId];
    return !snapshot.stopped && REMOTE_MODES.includes(choice) && feature.panel.modes?.includes(choice) ? choice : 'off';
  }

  function changed() {
    const snapshot = state();
    for (const action of active) {
      if (snapshot.stopped || snapshot.revision !== action.revision || mode(action.feature, snapshot) !== action.mode) action.controller.abort();
    }
    for (const listener of listeners) {
      try { listener(snapshot); } catch { /* A broken view must not prevent the stop. */ }
    }
  }

  // Storage events reach other tabs, including tabs using a different cached app build.
  const storageChanged = (event) => { if ([KEY, CONSENT_KEY, null].includes(event.key)) changed(); };
  events?.addEventListener('storage', storageChanged);

  function stopAll() {
    localStop = stopped(uuid(), false);
    changed(); // Abort here before any disk write, even when storage is full or unavailable.
    try {
      storage.setItem(KEY, JSON.stringify({ revision: localStop.revision }));
      localStop = null;
      // The epoch already invalidates old choices, even if this cleanup fails.
      try { storage.removeItem(CONSENT_KEY); } catch { /* Old choices cannot resume. */ }
    } catch { /* Remain stopped in memory; report that it could not be saved. */ }
    changed();
    return state();
  }

  function forgetConsent() {
    // Retain only a new stop epoch. A stale grant must not become valid after a wipe.
    stopAll();
  }

  /** Future feature setup must show its disclosure and obtain fresh consent before this call. */
  function allow(featureId, choice, expectedRevision) {
    const feature = features.get(featureId);
    const before = state();
    if (!feature || feature.panel.mode === 'device' || !REMOTE_MODES.includes(choice) ||
        !feature.panel.modes?.includes(choice) || !feature.network.length) throw new Error('This feature has no supported online mode.');
    if (!before.saved || before.revision !== expectedRevision) throw new Error('Sharing settings changed. Read the disclosure again.');
    const choices = Object.fromEntries(Object.entries({ ...before.choices, [featureId]: choice })
      .map(([id, mode]) => [id, { revision: before.revision, mode }]));
    // Grants never write the stop epoch. A concurrent stop wins even if this write
    // finishes later. Lost concurrent grants can only leave another feature off.
    storage.setItem(CONSENT_KEY, JSON.stringify(choices));
    localStop = null;
    changed();
    if (state().revision !== before.revision) throw new Error('Sharing settings changed. Read the disclosure again.');
  }

  /** Journal before dispatch. The adapter must start synchronously and obey the abort signal. */
  async function run(featureId, action) {
    const snapshot = state();
    const selected = mode(featureId, snapshot);
    if (!snapshot.saved || !REMOTE_MODES.includes(selected)) throw cancelled();
    const feature = features.get(featureId);
    const controller = new AbortController();
    const pending = { controller, revision: snapshot.revision, feature: featureId, mode: selected };
    active.add(pending);
    const entry = {
      id: uuid(), at: Date.now(), feature: featureId, mode: selected,
      title: feature.panel.label, summary: feature.summary, sends: feature.sends,
      result: 'requested',
    };
    let dispatched = false;
    let outcome = 'unconfirmed';
    try {
      await record(entry); // If the journal cannot be written, do not send.
      changed(); // A stop in another tab while writing must prevent dispatch.
      if (controller.signal.aborted) { outcome = 'cancelled'; throw cancelled(); }
      dispatched = true;
      const value = await action({ signal: controller.signal });
      if (controller.signal.aborted) throw cancelled();
      outcome = 'completed';
      return value;
    } finally {
      active.delete(pending);
      // Do not recreate a journal after a stop or a wipe. An unfinished request stays
      // explicitly unconfirmed. Terminal journal failure must never retry the action.
      const current = state();
      if (current.revision === snapshot.revision && !current.stopped) {
        try { await record({ ...entry, result: dispatched ? outcome : 'cancelled' }); } catch { /* The initial request remains. */ }
      }
    }
  }

  return {
    state, mode, stopAll, forgetConsent, allow, run,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    dispose() {
      for (const action of active) action.controller.abort();
      events?.removeEventListener('storage', storageChanged);
      listeners.clear();
    },
  };
}

// Storage is accessed lazily so unavailable localStorage fails closed inside state/stopAll.
export const sharing = createSharingControls({
  statements: DISCLOSURES,
  storage: {
    getItem: (key) => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
  },
  events: globalThis.window,
  record: recordSharing,
});
