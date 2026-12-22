/** Explicit one-time provider reads. Saved-message viewing and background setup are separate. */
import { getPair } from '../pairs.js';
import { listProviderAlertChannels } from '../alert-storage.js';
import { connectSavedAlertRoute } from '../saved-route-session.js';
import { disconnectAlertProvider, pollProviderAlerts } from '../online-alerts.js';
import { stopBackgroundAlerts } from '../background-alerts.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES, FEATURES } from '../disclosures.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

export async function receiveScreen(pairId) {
  const requestedHash = location.hash, pair = await getPair(pairId);
  if (location.hash !== requestedHash) return;
  if (!pair) return mount('Check for alerts', back(), h('h1', {}, 'That pair is no longer on this device'));
  const routes = (await listProviderAlertChannels(pairId)).filter(row => !row.revoked && row.verified && row.providerBinding.purpose === 'receive');
  if (location.hash !== requestedHash) return;
  if (!routes.length) return mount('Check for alerts', back(`#/p/${pairId}/inbox`), h('h1', {}, `Check for new alerts from ${pair.name}`),
    note('No verified receiving route is ready. Set up alerts together on a quiet day. Use another way to reach your person now.'),
    link('Read alerts already saved here', `#/p/${pairId}/inbox`, '', 'receive-inbox'),
    link('Set up alerts together', `#/p/${pairId}/alerts`, '', 'receive-setup'));

  const revision = sharing.state().revision, controller = new AbortController(), signal = controller.signal;
  let active = false, busy = false, handle = null, connection = null, connectingDba = false;
  const route = h('select', { testid: 'receive-route' }, ...routes.map(row => h('option', { value: row.id }, row.providerBinding.topic)));
  const consent = h('input', { type: 'checkbox', testid: 'receive-consent' });
  const status = h('p', { role: 'status', testid: 'receive-status' }, 'Off. No account is connected, and no new alerts have been checked.');
  const frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  const buttons = [];
  const update = () => {
    for (const el of buttons) el.disabled = busy || signal.aborted;
    poll.disabled ||= !handle || !consent.checked;
    for (const field of [route, consent]) field.disabled = busy || signal.aborted;
  };
  const action = (label, id, work, checking = false) => {
    const el = button(label, async () => {
      if (!active || busy || signal.aborted) return;
      busy = true; update();
      try {
        if (!consent.checked) throw new Error('Read and agree to the sharing details first.');
        await work();
      } catch (error) {
        if (active && !signal.aborted) status.textContent = `${error.name === 'AbortError' ? 'This action stopped.' : error.message || 'This action could not be confirmed.'}${checking ? ' Some alerts may already be saved. Open the saved inbox or use another way to reach your person.' : ''}`;
      } finally { busy = false; if (active) update(); }
    }, '', id);
    buttons.push(el); return el;
  };
  const connect = async () => {
    const chosen = routes.find(row => row.id === route.value);
    if (!chosen) throw new Error('Choose a saved receiving route.');
    connection?.abort(); if (handle) disconnectAlertProvider(handle); handle = null;
    connection = new AbortController();
    const combined = AbortSignal.any([signal, connection.signal]);
    connectingDba = true; document.body.append(frameBox);
    try {
      const connected = await connectSavedAlertRoute(pairId, chosen, 'receive', { revision, signal: combined, dbaContainer: frameBox });
      if (!active || combined.aborted || document.hidden) { disconnectAlertProvider(connected); throw new DOMException('Connection stopped', 'AbortError'); }
      handle = connected;
      status.textContent = `Connected. No inbox read has been requested by connecting.${connected.backgroundReview ? ' Some background alerts need review in full alert setup.' : ''}`;
    } finally { connectingDba = false; }
  };
  const signIn = action('Connect with my DBA device', 'receive-connect-dba', connect);
  const poll = action('Check for new alerts now', 'receive-check', async () => {
    const selected = handle;
    const result = await pollProviderAlerts(selected, { signal });
    if (!active || signal.aborted || handle !== selected) return;
    status.textContent = result.received.length === 1 ? 'One new alert was saved on this device. Open the saved inbox to read it.'
      : result.received.length ? `${result.received.length} new alerts were saved on this device. Open the saved inbox to read them.`
        : 'No new alert was confirmed. Check the saved inbox. This does not prove nobody sent one; use another way if you need to check.';
  }, true);
  const statement = DISCLOSURES.find(item => item.feature === FEATURES.circleAlerts);
  active = mount('Check for alerts', back(`#/p/${pairId}/inbox`), h('h1', {}, `Check for new alerts from ${pair.name}`),
    note('Opening this page sends nothing. Connect your own account, then separately check once. Nothing is published or acknowledged, and no background alert is enabled here.'),
    routes.length > 1 ? h('label', {}, 'Choose a saved receiving route', route) : h('details', {}, h('summary', {}, 'Saved route'), route),
    h('details', {}, h('summary', {}, 'What leaves this device and how to stop'), h('p', {}, statement.summary), ...statement.sends.map(item => h('dl', {},
      ...Object.entries(item).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)])))),
    h('label', {}, consent, ' I agree to use my SubEtha account to check this saved receiving route.'), signIn,
    note('DBA asks you once to approve every route saved here for this account, not only this one, so you can switch without approving again. A new approval is limited to ten cents per month in each permission group. An approval you already gave this app is used if it covers these routes, with the limit you chose then. You can take other routes out while approving. This page only reads. Provider reads cost credit. Signing in can replace earlier device permission; review background registrations in full alert setup.'),
    status, poll, link('Open the saved inbox', `#/p/${pairId}/inbox`, 'primary', 'receive-inbox'),
    button('Stop all app sharing', () => { sharing.stopAll(); void stopBackgroundAlerts().catch(() => {}); }, '', 'receive-stop'),
    note('There is no automatic polling or retry. Leaving, hiding, locking or stopping sharing disconnects this page. A failed check may already have saved some alerts.'),
    link('Full alert and background setup', `#/p/${pairId}/alerts`), link('Slow down', '#/slow-down'));
  if (!active) return;
  const disconnect = message => {
    connection?.abort(); if (handle) disconnectAlertProvider(handle); handle = null; status.textContent = message;
  };
  route.addEventListener('change', () => { disconnect('Route changed. Connect again before checking.'); update(); });
  consent.addEventListener('change', () => { if (!consent.checked) disconnect('Disconnected. Agree again before connecting.'); update(); });
  const unsubscribe = sharing.subscribe(state => {
    if (state.stopped || state.revision !== revision) { disconnect('Sharing is stopped. Reopen this page to set up again.'); controller.abort(); update(); }
  });
  const hide = () => {
    if (document.hidden && !connectingDba) { disconnect('This page disconnected while hidden. Reopen it to connect again.'); controller.abort(); update(); }
  };
  const leave = () => { controller.abort(); disconnect(''); };
  document.addEventListener('visibilitychange', hide); window.addEventListener('hashchange', leave);
  onLeave(() => { active = false; leave(); frameBox.remove(); unsubscribe(); document.removeEventListener('visibilitychange', hide); window.removeEventListener('hashchange', leave); });
  update();
}
