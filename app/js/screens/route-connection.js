/**
 * Connecting one saved, verified alert route for as long as a screen is open. The callback,
 * receive and signed-check screens use it. Nothing is sent by opening a screen or connecting.
 */
import { listProviderAlertChannels } from '../alert-storage.js';
import { disconnectAlertProvider } from '../online-alerts.js';
import { connectSavedAlertRoute } from '../saved-route-session.js';
import { sharing } from '../sharing.js';
import { h, note, onLeave } from '../ui.js';
import { lockPage, pageActions, watchPage } from './page-session.js';
import { approvalBox } from './sharing-parts.js';

/** This person's verified routes in one direction: 'send' or 'receive'. */
export const verifiedRoutes = async (pairId, purpose) => (await listProviderAlertChannels(pairId))
  .filter((row) => !row.revoked && row.verified && row.providerBinding.purpose === purpose);

export const approvalNote = (extra) => note(`DBA asks you once to approve every route saved here for this account, not only this one, so you can switch without approving again. A new approval is limited to ten cents per month in each permission group. An approval you already gave this app is used if it covers these routes, with the limit you chose then. You can take other routes out while approving. ${extra}`);

/**
 * @param {object} screen
 * @param {'send'|'receive'} screen.purpose
 * @param {string} screen.prefix   for test ids
 * @param {string} screen.off      status before connecting
 * @param {string} screen.connected status after connecting
 * @param {string} screen.reopen   what reopening the page is for, such as "connect again"
 * @param {() => void} screen.draw  updates the screen's own buttons; runs after every change
 * @param {() => Promise<void>} [screen.refresh] rereads what is saved on this device
 * @param {(error: Error, note?: string) => string} screen.explain why an action failed
 * @param {() => void} [screen.ended]   runs when this page cannot connect again
 * @param {() => boolean} [screen.otherWork] whether another part of the screen is busy
 */
export function routeConnection(pairId, routes, { purpose, prefix, off, connected, reopen, draw, refresh = async () => {}, explain, ended = () => {}, otherWork = () => false }) {
  const revision = sharing.state().revision, controller = new AbortController(), { signal } = controller;
  let active = false, handle = null, attempt = null, approving = false;
  const direction = purpose === 'send' ? 'sending' : 'receiving';
  const route = h('select', { testid: `${prefix}-route` }, ...routes.map((row) => h('option', { value: row.id }, row.providerBinding.topic)));
  const consent = h('input', { type: 'checkbox', testid: `${prefix}-consent` });
  const status = h('p', { role: 'status', testid: `${prefix}-status` }, off);
  const frameBox = approvalBox();
  const live = () => active && !signal.aborted;

  function update() {
    lockPage([route, consent], actions.isBusy() || otherWork() || signal.aborted || !routes.length);
    draw();
  }
  const actions = pageActions({
    ready: () => live() && !otherWork(),
    started() { update(); void refresh().catch(() => {}); },
    failed(error, extra) { if (live()) status.textContent = explain(error, extra); },
    async settled() {
      if (!live()) return;
      update();
      await refresh();
      if (live()) update();
    },
  });
  const action = (label, testid, work, extra) => actions.action(label, testid, async () => {
    if (!consent.checked) throw new Error('Read and agree to the sharing details first.');
    await work();
  }, extra);

  function disconnect(message) {
    attempt?.abort();
    if (handle) disconnectAlertProvider(handle);
    handle = null;
    status.textContent = message;
  }
  function end(message) {
    disconnect(message);
    controller.abort();
    ended();
    update();
  }

  const signIn = action('Connect with my DBA device', `${prefix}-connect-dba`, async () => {
    const chosen = routes.find((row) => row.id === route.value);
    if (!chosen) throw new Error(`Choose a saved ${direction} route.`);
    disconnect('Connecting. Nothing has been sent or checked.');
    attempt = new AbortController();
    const combined = AbortSignal.any([signal, attempt.signal]);
    approving = true;
    document.body.append(frameBox);
    try {
      const opened = await connectSavedAlertRoute(pairId, chosen, purpose, { revision, signal: combined, dbaContainer: frameBox });
      if (!active || combined.aborted || document.hidden) {
        disconnectAlertProvider(opened);
        throw new DOMException('Connection stopped', 'AbortError');
      }
      handle = opened;
      status.textContent = `Connected. ${connected}${opened.backgroundReview ? ' Some background alerts need review in full alert setup.' : ''}`;
    } finally { approving = false; }
  });

  /** Call with mount()'s result. Returns false when the screen was not shown. */
  function open(shown) {
    active = shown;
    if (!shown) return false;
    const changed = () => { update(); void refresh().then(() => { if (live()) update(); }).catch(() => {}); };
    route.addEventListener('change', () => { disconnect('Route changed. Connect again before using it.'); changed(); });
    consent.addEventListener('change', () => { if (!consent.checked) disconnect('Disconnected. Agree again before connecting.'); changed(); });
    onLeave(() => { active = false; frameBox.remove(); });
    watchPage({
      revision,
      stopped: () => end(`Sharing is stopped. Reopen this page to ${reopen}.`),
      // DBA's approval opens its own tab, which hides this one.
      hidden: () => { if (!approving) end(`This page disconnected while hidden. Reopen it to ${reopen}.`); },
      left: () => end(''),
    });
    return true;
  }

  return {
    signal, status, consent, signIn, action, update, open, live, isBusy: actions.isBusy,
    handle: () => handle, routeId: () => route.value,
    /** Connected, agreed and still open. */
    usable: () => Boolean(handle) && consent.checked && !signal.aborted,
    picker: () => (routes.length > 1 ? h('label', {}, `Choose a saved ${direction} route`, route) : h('details', {}, h('summary', {}, 'Saved route'), route)),
  };
}
