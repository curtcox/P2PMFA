/** Short signed-check flow using already verified routes. No provider work happens on open. */
import { getPair } from '../pairs.js';
import { FEATURES } from '../disclosures.js';
import { back, h, link, mount, note, onLeave } from '../ui.js';
import { presenceControls } from './presence-controls.js';
import { approvalNote, routeConnection, verifiedRoutes } from './route-connection.js';
import { stopSharingButton, whatLeaves } from './sharing-parts.js';

export async function signedCheckScreen(pairId) {
  const requestedHash = location.hash, pair = await getPair(pairId);
  if (location.hash !== requestedHash) return;
  if (!pair) return mount('Signed checks', back(), h('h1', {}, 'That pair is no longer on this device'));
  if (!pair.presence?.binding || pair.presence.epoch !== (pair.epoch ?? 0)) return mount('Signed checks', back(`#/p/${pairId}`),
    h('h1', {}, `Signed checks with ${pair.name}`), note('Compare signing keys together first. Call on a number you already have if you need to check now.'),
    link('Set up signing keys together', `#/p/${pairId}/presence-setup`, '', 'signed-setup'), link('Slow down', '#/slow-down'));
  const routes = await verifiedRoutes(pairId, 'send');
  if (location.hash !== requestedHash) return;
  const connection = routeConnection(pairId, routes, {
    purpose: 'send', prefix: 'signed', off: 'Off. Saved checks can be read here without connecting an account.',
    connected: 'Choose a question or answer below. Connecting sends no signed message.', reopen: 'read saved checks or connect again',
    explain: error => error.message || 'Connection could not be confirmed. Call another way.',
    draw() {}, refresh: () => refresh(), ended: () => signed.el.replaceChildren(), otherWork: () => signed.isBusy(),
  });
  const { status, signal } = connection;
  const signed = presenceControls(pair, { handle: connection.handle, signal, active: connection.live, compact: true,
    canSend: () => connection.usable() && !connection.isBusy(), onBusyChange: connection.update });
  const refresh = () => signed.refresh().catch(() => {
    if (connection.live()) { signed.el.replaceChildren(); status.textContent = 'Saved checks could not be opened. Reopen this page or call another way.'; }
  });
  const shown = mount('Signed checks', back(`#/p/${pairId}`), h('h1', {}, `Signed checks with ${pair.name}`),
    note('Hang up first. Check a request through the paired device. A missing answer means slow down and use another way. A Yes never approves a payment or skips a wait.'),
    link('Connect to check for new questions and answers', `#/p/${pairId}/receive`, '', 'signed-receive'),
    link('Open alerts already saved here', `#/p/${pairId}/inbox`, '', 'signed-inbox'),
    routes.length ? h('details', { testid: 'signed-connection' }, h('summary', {}, 'Connect my account to ask or answer'),
      connection.picker(), whatLeaves(FEATURES.circleAlerts),
      h('label', {}, connection.consent, ' I agree to use my SubEtha account for signed questions, answers and their storage receipt checks.'), connection.signIn,
      approvalNote('Provider requests cost credit. Signing in can change background device permission; review it in full alert setup.'))
      : note('No verified sending route is ready. Saved checks are still shown below. Set up online alerts together on a quiet day. Call another way now.'),
    status, signed.el,
    stopSharingButton('signed-stop'),
    note('There is no automatic sending or inbox polling. Leaving, hiding, locking or stopping sharing disconnects this page. An uncertain send is never sent again by a receipt check.'),
    link('Full alert setup', `#/p/${pairId}/alerts`, '', 'signed-alert-setup'), link('Slow down', '#/slow-down'));
  if (!connection.open(shown)) return;
  const timer = setInterval(() => { if (!connection.isBusy() && !signed.isBusy()) void refresh(); }, 1000);
  onLeave(() => clearInterval(timer));
  connection.update(); await refresh();
}
