import { DISCLOSURES, FEATURES } from '../disclosures.js';
import { stopBackgroundAlerts } from '../background-alerts.js';
import { sharing } from '../sharing.js';
import { clearSharingHistory, sharingHistory } from '../store.js';
import { back, button, formatDate, h, link, mount, note, onLeave } from '../ui.js';

const results = {
  requested: 'Requested. Delivery is not confirmed.',
  completed: 'The service action completed. This does not prove anyone read it.',
  unconfirmed: 'Delivery is not confirmed. Some data may have reached the service.',
  cancelled: 'Stopped before sending.',
};

function details(sends) {
  return sends.map((send) => h('dl', {}, ...[
    ['What leaves this device', send.what], ['Who receives it', send.to],
    ['How long it stays', send.kept], ['How to stop it', send.stop],
  ].map(([label, text]) => [h('dt', {}, label), h('dd', {}, text)]).flat()));
}

export async function disclosuresScreen() {
  let active = false;
  let sequence = 0;
  const status = h('p', { role: 'status', testid: 'sharing-status' });
  const error = h('p', { role: 'alert', testid: 'sharing-error' });
  const history = h('div', { testid: 'sharing-history', 'aria-live': 'polite' });
  const updateStatus = (state) => {
    status.textContent = state.saved
      ? (state.stopped ? 'App sharing is off. Local checks and notes still work.' : 'Agreed provider requests are allowed. Each feature also needs its own connection and setup. Local checks and notes still work.')
      : 'Sharing is stopped in this tab. The stop setting could not be saved. Close other app tabs too.';
    for (const badge of document.querySelectorAll('[data-sharing-feature]')) {
      const mode = sharing.mode(badge.dataset.sharingFeature, state);
      badge.textContent = mode === 'device' ? 'On this device' : mode === 'own-account' ? 'My own provider account (requests allowed)' : 'Off';
    }
  };
  const stop = button('Stop all app sharing', async () => { updateStatus(sharing.stopAll()); try { await stopBackgroundAlerts(); } catch { error.textContent = 'Local background alerts are disabled. Browser unsubscribe was not confirmed; check SubEtha for remaining endpoints and charges.'; } }, 'primary', 'sharing-stop');
  const refreshHistory = async () => {
    const current = ++sequence;
    try {
      const entries = await sharingHistory();
      if (!active || current !== sequence) return;
      history.replaceChildren(entries.length
        ? h('ol', { class: 'sharing-history' }, ...entries.map((entry) => h('li', {},
          h('h3', {}, entry.title), h('p', {}, formatDate(entry.at)),
          h('p', {}, entry.mode === 'own-account' ? 'My own provider account' : 'Hosted service'),
          h('p', {}, results[entry.result] || results.unconfirmed),
          h('p', {}, entry.summary), ...details(entry.sends))))
        : h('p', {}, 'No app sharing requests are recorded on this device.'));
    } catch {
      if (active && current === sequence) error.textContent = 'The sharing history could not be opened. No data was sent by opening this screen.';
    }
  };
  const clear = button('Clear sharing history on this device', async () => {
    clear.disabled = true;
    error.textContent = '';
    try { await clearSharingHistory(); await refreshHistory(); }
    catch { if (active) error.textContent = 'The sharing history could not be cleared. Please try again.'; }
    finally { if (active) clear.disabled = false; }
  }, 'quiet', 'sharing-clear-history');
  active = mount('What this app sends', back(), h('h1', {}, 'What this app sends'),
    h('p', { class: 'disclosure' }, 'Pairing and code checks stay on this device. Online alerts need your separate consent.'),
    h('p', {}, 'Local checks work offline. Optional SubEtha alerts require setup with each paired person. Signed side-channel checks need signing-key setup together. Separate Cronly practice reminders require their own consent, dedicated job and DBA sign-in.'),
    h('p', {}, 'Online alerts and signed identity checks use your SubEtha account only after you agree. Pair keys and readable messages stay on your devices.'),
    status, stop,
    note('Stopping app sharing cannot recall data already sent or stop files you share yourself. It does not remove a wait or approval set up with another service. App files can still load and update.'),
    ...DISCLOSURES.map((statement) => h('section', { class: 'sharing-feature', testid: `sharing-${statement.feature}`, 'aria-labelledby': `sharing-${statement.feature}-title` },
      h('h2', { id: `sharing-${statement.feature}-title` }, statement.panel.label),
      h('p', { class: 'badge trust-high', 'data-sharing-feature': statement.feature }, statement.panel.mode === 'device' ? 'On this device' : sharing.mode(statement.feature) === 'own-account' ? 'My own provider account (requests allowed)' : 'Off'),
      h('p', {}, statement.summary),
      h('details', { class: 'fallback' }, h('summary', {}, 'What is sent, who sees it, and how to stop'), ...details(statement.sends)),
      [FEATURES.circleAlerts, FEATURES.backgroundAlerts].includes(statement.feature) ? note('Choose a paired person, then open optional online alert setup. A saved route alone does not keep a connection open.') : link('Open this feature', statement.panel.route))),
    h('h2', {}, 'App sharing history'),
    note('The latest 100 requests are kept here, with their disclosure text and outcome. Notes, keys, messages, account details and credentials are never part of this list. It does not record app updates, websites you open, printouts or files you share yourself.'),
    note('An empty or cleared list does not prove nothing was sent. Clearing it does not delete data from anyone else. A stopped or failed request may already have reached a service.'),
    history, clear, error);
  if (active) {
    updateStatus(sharing.state());
    const unsubscribe = sharing.subscribe(updateStatus);
    onLeave(() => { active = false; sequence++; unsubscribe(); });
    await refreshHistory();
  }
}
