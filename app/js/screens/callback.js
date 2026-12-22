/** Short, explicitly consented callback flow. Setup and background delivery stay separate. */
import { getPair } from '../pairs.js';
import { alertNow } from '../alert-storage.js';
import { listAlertOutbox } from '../alert-outbox.js';
import { sendProviderAlert, checkPreviousProviderCallback } from '../online-alerts.js';
import { FEATURES } from '../disclosures.js';
import { back, h, link, mount, note } from '../ui.js';
import { approvalNote, routeConnection, verifiedRoutes } from './route-connection.js';
import { stopSharingButton, whatLeaves } from './sharing-parts.js';

export async function callbackScreen(pairId) {
  const pair = await getPair(pairId);
  if (!pair) return mount('Pair not found', back('#/slow-down'), h('h1', {}, 'Pair with this person first'));
  const routes = await verifiedRoutes(pairId, 'send');
  if (!routes.length) return mount('Ask for a callback', back('#/slow-down'), h('h1', {}, `Ask ${pair.name} to call back`),
    note('No verified sending route is ready. Call on a number you already have. Set up online alerts together on a quiet day.'),
    link('Set up alerts together', `#/p/${pairId}/alerts`, '', 'callback-setup'), link('Back to slow down', '#/slow-down'));

  let blocked = false, latest = null, reads = 0;
  const saved = h('p', { testid: 'callback-saved' }), receipt = h('p', { class: 'receipt', testid: 'callback-receipt' });
  const connection = routeConnection(pairId, routes, {
    purpose: 'send', prefix: 'callback', off: 'Off. Connect only when you want to ask for a callback or check a saved request.',
    connected: 'No callback request has been sent by connecting.', reopen: 'set up again',
    explain: error => error.name === 'AbortError' ? 'This action stopped. A send may already have arrived. Check its saved receipt after reconnecting.' : error.message || 'This request could not be confirmed. Call another way.',
    draw() {
      send.disabled ||= !connection.usable() || blocked;
      check.disabled ||= !connection.usable() || !latest;
    },
    refresh: () => refresh().catch(() => { if (connection.live()) status.textContent = 'The saved request could not be opened. Call another way.'; }),
  });
  const { status, signal } = connection;
  async function refresh() {
    const selected = connection.routeId(), read = ++reads;
    const rows = (await listAlertOutbox()).filter(row => row.channel === selected && row.practice === false && !row.protocol)
      .sort((a, b) => b.queued - a.queued || b.id.localeCompare(a.id));
    if (!connection.live() || read !== reads || connection.routeId() !== selected) return;
    latest = rows[0] || null;
    blocked = !!latest && (latest.expires > alertNow() || ['queued', 'unconfirmed'].includes(latest.state));
    saved.textContent = !latest ? 'No callback request is saved for this route.' : latest.state === 'delivered'
      ? `SubEtha saved the earlier request. This does not prove ${pair.name} saw it. Call another way if you need help now.`
      : latest.state === 'unconfirmed' ? 'The saved request may have arrived. Check its receipt. Do not send it again.'
        : latest.state === 'queued' ? 'A saved request was not sent. Use another way to reach your person.' : 'The saved request is no longer current. Use another way to reach your person.';
    receipt.textContent = latest?.receiptId ? `Service receipt: ${latest.receiptId}` : '';
  }
  const showResult = result => {
    if (!connection.live()) return;
    status.textContent = result?.outcome === 'delivered'
      ? `SubEtha saved the request. This does not prove ${pair.name} saw it. Call on a number you already have if you need help now.`
      : 'This request is unconfirmed. It may have arrived. Check its saved receipt and use another way to reach your person.';
  };
  const send = connection.action(`Ask ${pair.name} to call me back`, 'callback-send', async () => showResult(await sendProviderAlert(connection.handle(), { signal })));
  const check = connection.action('Check the saved request receipt', 'callback-check', async () => showResult(await checkPreviousProviderCallback(connection.handle(), { signal })));
  const shown = mount('Ask for a callback', back('#/slow-down'), h('h1', {}, `Ask ${pair.name} to call back`),
    note('Hang up first. This sends one encrypted request through the route you practised together. There are no automatic texts or calls. This does not start, end or cancel an enforced wait.'),
    connection.picker(), whatLeaves(FEATURES.circleAlerts),
    h('label', {}, connection.consent, ' I agree to use my SubEtha account for this callback request and its receipt checks.'),
    connection.signIn, approvalNote('Provider requests cost credit. Connecting alone sends no callback. Review any changed background device permissions in full alert setup.'),
    status, send, check, saved, receipt,
    stopSharingButton('callback-stop'),
    note('The request lasts ten minutes. Repeated taps use the same saved request. A request with an uncertain outcome is never automatically sent again.'),
    link('Full alert setup and saved inbox', `#/p/${pairId}/alerts`), link('Back to slow down', '#/slow-down'));
  if (!connection.open(shown)) return;
  await refresh(); connection.update();
}
