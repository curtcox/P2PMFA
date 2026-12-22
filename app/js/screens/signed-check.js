/** Short signed-check flow using already verified routes. No provider work happens on open. */
import { getPair } from '../store.js';
import { listProviderAlertChannels } from '../alert-storage.js';
import { connectSavedAlertRoute } from '../saved-route-session.js';
import { disconnectAlertProvider } from '../online-alerts.js';
import { presenceControls } from './presence-controls.js';
import { stopBackgroundAlerts } from '../background-alerts.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES, FEATURES } from '../disclosures.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

export async function signedCheckScreen(pairId) {
  const requestedHash = location.hash, pair = await getPair(pairId);
  if (location.hash !== requestedHash) return;
  if (!pair) return mount('Signed checks', back(), h('h1', {}, 'That pair is no longer on this device'));
  if (!pair.presence?.binding || pair.presence.epoch !== (pair.epoch ?? 0)) return mount('Signed checks', back(`#/p/${pairId}`),
    h('h1', {}, `Signed checks with ${pair.name}`), note('Compare signing keys together first. Call on a number you already have if you need to check now.'),
    link('Set up signing keys together', `#/p/${pairId}/presence-setup`, '', 'signed-setup'), link('Slow down', '#/slow-down'));
  const routes = (await listProviderAlertChannels(pairId)).filter(row => !row.revoked && row.verified && row.providerBinding.purpose === 'send');
  if (location.hash !== requestedHash) return;
  const revision = sharing.state().revision, controller = new AbortController(), signal = controller.signal;
  let active = false, busy = false, handle = null, connection = null, connectingDba = false;
  const route = h('select', { testid: 'signed-route' }, ...routes.map(row => h('option', { value: row.id }, row.providerBinding.topic)));
  const consent = h('input', { type: 'checkbox', testid: 'signed-consent' });
  const status = h('p', { role: 'status', testid: 'signed-status' }, 'Off. Saved checks can be read here without connecting an account.');
  const frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  const signed = presenceControls(pair, { handle: () => handle, signal, active: () => active && !signal.aborted, compact: true,
    canSend: () => !!handle && consent.checked && !busy && !signal.aborted, onBusyChange: () => update() });
  const buttons = [];
  function update() {
    const disabled = busy || signed.isBusy() || signal.aborted || !routes.length;
    for (const field of [...buttons, route, consent]) field.disabled = disabled;
  }
  const refresh = () => signed.refresh().catch(() => {
    if (active && !signal.aborted) { signed.el.replaceChildren(); status.textContent = 'Saved checks could not be opened. Reopen this page or call another way.'; }
  });
  const action = (label, id) => {
    const el = button(label, async () => {
      if (!active || busy || signed.isBusy() || signal.aborted) return;
      busy = true; update(); void refresh();
      try {
        if (!consent.checked) throw new Error('Read and agree to the sharing details first.');
        const chosen = routes.find(row => row.id === route.value);
        if (!chosen) throw new Error('Choose a saved sending route.');
        disconnect('Connecting. No signed message has been sent.');
        connection = new AbortController();
        const combined = AbortSignal.any([signal, connection.signal]);
        connectingDba = true; document.body.append(frameBox);
        const connected = await connectSavedAlertRoute(pairId, chosen, 'send', { revision, signal: combined, dbaContainer: frameBox });
        if (!active || combined.aborted || document.hidden) { disconnectAlertProvider(connected); throw new DOMException('Connection stopped', 'AbortError'); }
        handle = connected;
        status.textContent = `Connected. Choose a question or answer below. Connecting sends no signed message.${connected.backgroundReview ? ' Some background alerts need review in full alert setup.' : ''}`;
      } catch (error) {
        if (active && !signal.aborted) status.textContent = error.message || 'Connection could not be confirmed. Call another way.';
      } finally { connectingDba = false; busy = false; if (active && !signal.aborted) { update(); await refresh(); } }
    }, '', id);
    buttons.push(el); return el;
  };
  const signIn = action('Connect with my DBA device', 'signed-connect-dba');
  const statement = DISCLOSURES.find(item => item.feature === FEATURES.circleAlerts);
  active = mount('Signed checks', back(`#/p/${pairId}`), h('h1', {}, `Signed checks with ${pair.name}`),
    note('Hang up first. Check a request through the paired device. A missing answer means slow down and use another way. A Yes never approves a payment or skips a wait.'),
    link('Connect to check for new questions and answers', `#/p/${pairId}/receive`, '', 'signed-receive'),
    link('Open alerts already saved here', `#/p/${pairId}/inbox`, '', 'signed-inbox'),
    routes.length ? h('details', { testid: 'signed-connection' }, h('summary', {}, 'Connect my account to ask or answer'),
      routes.length > 1 ? h('label', {}, 'Choose a saved sending route', route) : h('details', {}, h('summary', {}, 'Saved sending route'), route),
      h('details', {}, h('summary', {}, 'What leaves this device and how to stop'), h('p', {}, statement.summary), ...statement.sends.map(item => h('dl', {},
        ...Object.entries(item).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)])))),
      h('label', {}, consent, ' I agree to use my SubEtha account for signed questions, answers and their storage receipt checks.'), signIn,
      note('DBA asks you once to approve every route saved here for this account, not only this one, so you can switch without approving again. A new approval is limited to ten cents per month in each permission group. An approval you already gave this app is used if it covers these routes, with the limit you chose then. You can take other routes out while approving. Provider requests cost credit. Signing in can change background device permission; review it in full alert setup.'))
      : note('No verified sending route is ready. Saved checks are still shown below. Set up online alerts together on a quiet day. Call another way now.'),
    status, signed.el,
    button('Stop all app sharing', () => { sharing.stopAll(); void stopBackgroundAlerts().catch(() => {}); }, '', 'signed-stop'),
    note('There is no automatic sending or inbox polling. Leaving, hiding, locking or stopping sharing disconnects this page. An uncertain send is never sent again by a receipt check.'),
    link('Full alert setup', `#/p/${pairId}/alerts`, '', 'signed-alert-setup'), link('Slow down', '#/slow-down'));
  if (!active) return;
  function disconnect(message) {
    connection?.abort(); if (handle) disconnectAlertProvider(handle); handle = null;
    status.textContent = message;
  }
  route.addEventListener('change', () => { disconnect('Route changed. Connect again before sending or checking a receipt.'); update(); void refresh(); });
  consent.addEventListener('change', () => { if (!consent.checked) disconnect('Disconnected. Agree again before connecting.'); update(); void refresh(); });
  const stop = message => { disconnect(message); controller.abort(); signed.el.replaceChildren(); update(); };
  const unsubscribe = sharing.subscribe(state => {
    if (state.stopped || state.revision !== revision) stop('Sharing is stopped. Reopen this page to read saved checks or connect again.');
  });
  const timer = setInterval(() => { if (!busy && !signed.isBusy()) void refresh(); }, 1000);
  const hide = () => { if (document.hidden && !connectingDba) stop('This page disconnected while hidden. Reopen it to read saved checks or connect again.'); };
  const leave = () => stop('');
  document.addEventListener('visibilitychange', hide); window.addEventListener('hashchange', leave);
  onLeave(() => { active = false; leave(); clearInterval(timer); frameBox.remove(); unsubscribe(); document.removeEventListener('visibilitychange', hide); window.removeEventListener('hashchange', leave); });
  update(); await refresh();
}
