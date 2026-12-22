/** Explicit one-time provider reads. Saved-message viewing and background setup are separate. */
import { getPair } from '../pairs.js';
import { pollProviderAlerts } from '../online-alerts.js';
import { FEATURES } from '../disclosures.js';
import { back, h, link, mount, note } from '../ui.js';
import { approvalNote, routeConnection, verifiedRoutes } from './route-connection.js';
import { stopSharingButton, whatLeaves } from './sharing-parts.js';

export async function receiveScreen(pairId) {
  const requestedHash = location.hash, pair = await getPair(pairId);
  if (location.hash !== requestedHash) return;
  if (!pair) return mount('Check for alerts', back(), h('h1', {}, 'That pair is no longer on this device'));
  const routes = await verifiedRoutes(pairId, 'receive');
  if (location.hash !== requestedHash) return;
  if (!routes.length) return mount('Check for alerts', back(`#/p/${pairId}/inbox`), h('h1', {}, `Check for new alerts from ${pair.name}`),
    note('No verified receiving route is ready. Set up alerts together on a quiet day. Use another way to reach your person now.'),
    link('Read alerts already saved here', `#/p/${pairId}/inbox`, '', 'receive-inbox'),
    link('Set up alerts together', `#/p/${pairId}/alerts`, '', 'receive-setup'));

  const connection = routeConnection(pairId, routes, {
    purpose: 'receive', prefix: 'receive', off: 'Off. No account is connected, and no new alerts have been checked.',
    connected: 'No inbox read has been requested by connecting.', reopen: 'set up again',
    explain: (error, extra = '') => `${error.name === 'AbortError' ? 'This action stopped.' : error.message || 'This action could not be confirmed.'}${extra}`,
    draw() { poll.disabled ||= !connection.usable(); },
  });
  const { status, signal } = connection;
  const poll = connection.action('Check for new alerts now', 'receive-check', async () => {
    const selected = connection.handle();
    const result = await pollProviderAlerts(selected, { signal });
    if (!connection.live() || connection.handle() !== selected) return;
    status.textContent = result.received.length === 1 ? 'One new alert was saved on this device. Open the saved inbox to read it.'
      : result.received.length ? `${result.received.length} new alerts were saved on this device. Open the saved inbox to read them.`
        : 'No new alert was confirmed. Check the saved inbox. This does not prove nobody sent one; use another way if you need to check.';
  }, ' Some alerts may already be saved. Open the saved inbox or use another way to reach your person.');
  const shown = mount('Check for alerts', back(`#/p/${pairId}/inbox`), h('h1', {}, `Check for new alerts from ${pair.name}`),
    note('Opening this page sends nothing. Connect your own account, then separately check once. Nothing is published or acknowledged, and no background alert is enabled here.'),
    connection.picker(), whatLeaves(FEATURES.circleAlerts),
    h('label', {}, connection.consent, ' I agree to use my SubEtha account to check this saved receiving route.'), connection.signIn,
    approvalNote('This page only reads. Provider reads cost credit. Signing in can replace earlier device permission; review background registrations in full alert setup.'),
    status, poll, link('Open the saved inbox', `#/p/${pairId}/inbox`, 'primary', 'receive-inbox'),
    stopSharingButton('receive-stop'),
    note('There is no automatic polling or retry. Leaving, hiding, locking or stopping sharing disconnects this page. A failed check may already have saved some alerts.'),
    link('Full alert and background setup', `#/p/${pairId}/alerts`), link('Slow down', '#/slow-down'));
  if (connection.open(shown)) connection.update();
}
