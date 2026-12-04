/** Short, explicitly consented callback flow. Setup and background delivery stay separate. */
import { getPair } from '../store.js';
import { alertNow, listProviderAlertChannels } from '../alert-storage.js';
import { listAlertOutbox } from '../alert-outbox.js';
import { disconnectAlertProvider, sendProviderAlert, checkPreviousProviderCallback } from '../online-alerts.js';
import { connectSavedAlertRoute } from '../saved-route-session.js';
import { stopBackgroundAlerts } from '../background-alerts.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES } from '../disclosures.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

export async function callbackScreen(pairId) {
  const pair = await getPair(pairId);
  if (!pair) return mount('Pair not found', back('#/slow-down'), h('h1', {}, 'Pair with this person first'));
  const routes = (await listProviderAlertChannels(pairId)).filter(row => !row.revoked && row.verified && row.providerBinding.purpose === 'send');
  if (!routes.length) return mount('Ask for a callback', back('#/slow-down'), h('h1', {}, `Ask ${pair.name} to call back`),
    note('No verified sending route is ready. Call on a number you already have. Set up online alerts together on a quiet day.'),
    link('Set up alerts together', `#/p/${pairId}/alerts`, '', 'callback-setup'), link('Back to slow down', '#/slow-down'));

  const revision = sharing.state().revision, controller = new AbortController(), signal = controller.signal;
  let active = false, busy = false, handle = null, connection = null, connectingDba = false, blocked = false, latest = null, selection = 0;
  const route = h('select', { testid: 'callback-route' }, ...routes.map(row => h('option', { value: row.id }, row.providerBinding.topic)));
  const consent = h('input', { type: 'checkbox', testid: 'callback-consent' });
  const token = h('input', { type: 'password', autocomplete: 'off', maxlength: '515', testid: 'callback-token' });
  const status = h('p', { role: 'status', testid: 'callback-status' }, 'Off. Connect only when you want to ask for a callback or check a saved request.');
  const saved = h('p', { testid: 'callback-saved' }), receipt = h('p', { class: 'receipt', testid: 'callback-receipt' });
  const frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  const buttons = [];
  const update = () => {
    for (const el of buttons) el.disabled = busy || signal.aborted;
    send.disabled ||= !handle || !consent.checked || blocked;
    check.disabled ||= !handle || !consent.checked || !latest;
    route.disabled = busy || signal.aborted; consent.disabled = busy || signal.aborted; token.disabled = busy || signal.aborted;
  };
  const action = (label, id, work) => {
    const el = button(label, async () => {
      if (!active || busy || signal.aborted) return;
      busy = true; update();
      try {
        if (!consent.checked) throw new Error('Read and agree to the sharing details first.');
        await work();
      } catch (error) {
        if (active && !signal.aborted) status.textContent = error.name === 'AbortError' ? 'This action stopped. A send may already have arrived. Check its saved receipt after reconnecting.' : error.message || 'This request could not be confirmed. Call another way.';
      } finally {
        busy = false;
        if (active && !signal.aborted) { await refresh().catch(() => { status.textContent = 'The saved request could not be opened. Call another way.'; }); update(); }
      }
    }, '', id);
    buttons.push(el); return el;
  };
  async function refresh() {
    const selected = route.value, version = selection;
    const rows = (await listAlertOutbox()).filter(row => row.channel === selected && row.practice === false && !row.protocol)
      .sort((a, b) => b.queued - a.queued || b.id.localeCompare(a.id));
    if (!active || signal.aborted || version !== selection) return;
    latest = rows[0] || null;
    blocked = !!latest && (latest.expires > alertNow() || ['queued', 'unconfirmed'].includes(latest.state));
    saved.textContent = !latest ? 'No callback request is saved for this route.' : latest.state === 'delivered'
      ? `SubEtha saved the earlier request. This does not prove ${pair.name} saw it. Call another way if you need help now.`
      : latest.state === 'unconfirmed' ? 'The saved request may have arrived. Check its receipt. Do not send it again.'
        : latest.state === 'queued' ? 'A saved request was not sent. Use another way to reach your person.' : 'The saved request is no longer current. Use another way to reach your person.';
    receipt.textContent = latest?.receiptId ? `Service receipt: ${latest.receiptId}` : '';
  }
  const connectWith = async useDba => {
    const chosen = routes.find(row => row.id === route.value);
    if (!chosen) throw new Error('Choose a saved route.');
    connection?.abort(); if (handle) disconnectAlertProvider(handle); handle = null;
    connection = new AbortController();
    const combined = AbortSignal.any([signal, connection.signal]);
    const secret = token.value.trim(); token.value = ''; connectingDba = useDba;
    if (useDba) document.body.append(frameBox);
    try {
      const connected = await connectSavedAlertRoute(pairId, chosen, 'send', { token: secret, revision, signal: combined,
        ...(useDba ? { dbaContainer: frameBox } : {}) });
      if (!active || combined.aborted || document.hidden) { disconnectAlertProvider(connected); throw new DOMException('Connection stopped', 'AbortError'); }
      handle = connected;
      status.textContent = `Connected. No callback request has been sent by connecting.${connected.backgroundReview ? ' Some background alerts need review in alert setup.' : ''}`;
    } finally { connectingDba = false; }
  };
  const signIn = action('Connect with my DBA device', 'callback-connect-dba', () => connectWith(true));
  const connectToken = action('Connect with this token', 'callback-connect-token', () => connectWith(false));
  const showResult = result => {
    if (!active || signal.aborted) return;
    status.textContent = result?.outcome === 'delivered'
      ? `SubEtha saved the request. This does not prove ${pair.name} saw it. Call on a number you already have if you need help now.`
      : 'This request is unconfirmed. It may have arrived. Check its saved receipt and use another way to reach your person.';
  };
  const send = action(`Ask ${pair.name} to call me back`, 'callback-send', async () => showResult(await sendProviderAlert(handle, { signal })));
  const check = action('Check the saved request receipt', 'callback-check', async () => showResult(await checkPreviousProviderCallback(handle, { signal })));
  const statement = DISCLOSURES.find(item => item.feature === 'circle-alerts');
  active = mount('Ask for a callback', back('#/slow-down'), h('h1', {}, `Ask ${pair.name} to call back`),
    note('Hang up first. This sends one encrypted request through the route you practised together. There are no automatic texts or calls. This does not start, end or cancel an enforced wait.'),
    routes.length > 1 ? h('label', {}, 'Choose a saved sending route', route) : h('details', {}, h('summary', {}, 'Saved route'), route),
    h('details', {}, h('summary', {}, 'What leaves this device and how to stop'), h('p', {}, statement.summary), ...statement.sends.map(item => h('dl', {},
      ...Object.entries(item).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)])))),
    h('label', {}, consent, ' I agree to use my SubEtha account for this callback request and its receipt checks.'),
    signIn, note('DBA permission is limited to ten cents per month in each permission group. Provider requests cost credit. Connecting alone sends no callback. Review any changed background device permissions in alert setup.'),
    h('details', {}, h('summary', {}, 'Use a short-lived SubEtha token instead'), h('label', {}, 'Your token for this page only', token), connectToken),
    status, send, check, saved, receipt,
    button('Stop all app sharing', () => { sharing.stopAll(); void stopBackgroundAlerts().catch(() => {}); }, '', 'callback-stop'),
    note('The request lasts ten minutes. Repeated taps use the same saved request. A request with an uncertain outcome is never automatically sent again.'),
    link('Full alert setup and saved inbox', `#/p/${pairId}/alerts`), link('Back to slow down', '#/slow-down'));
  if (!active) return;
  const disconnect = message => {
    selection++; connection?.abort(); if (handle) disconnectAlertProvider(handle); handle = null; token.value = ''; status.textContent = message;
  };
  route.addEventListener('change', () => { disconnect('Route changed. Connect again before sending or checking.'); void refresh().then(update).catch(() => {}); update(); });
  consent.addEventListener('change', () => { if (!consent.checked) disconnect('Disconnected. Agree again before connecting.'); update(); });
  const unsubscribe = sharing.subscribe(state => {
    if (state.stopped || state.revision !== revision) { disconnect('Sharing is stopped. Reopen this page to set up again.'); controller.abort(); update(); }
  });
  const hide = () => {
    if (document.hidden && !connectingDba) { disconnect('This page disconnected while hidden. Reopen it to connect again.'); controller.abort(); update(); }
  };
  // The next route can await storage before mounting. Revoke this page's session at
  // navigation itself, so an in-flight request cannot outlive the chosen screen.
  const leave = () => { controller.abort(); disconnect('This page disconnected. Reopen it to connect again.'); update(); };
  document.addEventListener('visibilitychange', hide); window.addEventListener('hashchange', leave);
  onLeave(() => { active = false; leave(); frameBox.remove(); unsubscribe(); document.removeEventListener('visibilitychange', hide); window.removeEventListener('hashchange', leave); });
  await refresh(); update();
}
