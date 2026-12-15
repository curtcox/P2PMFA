import { SERVICES } from '../services.js';
import { getPair } from '../store.js';
import { listProviderAlertChannels, readAlertChannel, closeAlertChannel } from '../alert-storage.js';
import { connectAlertProvider, disconnectAlertProvider, sendProviderAlert, checkPreviousProviderAlert,
  confirmProviderSender, verifyProviderReceiver, pollProviderAlerts, readSavedProviderAlerts } from '../online-alerts.js';
import { quoteBackgroundAlerts, enableBackgroundAlerts, removeBackgroundEndpoint, stopBackgroundAlerts } from '../background-alerts.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES } from '../disclosures.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';
import { presenceControls, presenceMessage } from './presence-controls.js';
import { reminderReceiptControls } from './reminder-receipts.js';

export async function alertsScreen(pairId) {
  const pair = await getPair(pairId);
  if (!pair) return mount('Pair not found', back(), h('h1', {}, 'Pair with this person first'));
  const saved = await listProviderAlertChannels(pairId);
  const revision = sharing.state().revision;
  const controller = new AbortController(), signal = controller.signal;
  let connectingDba = false;
  const approvalController = new AbortController();
  const frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  let active = false, handle = null, selected = null, lastReceipt = null;
  const reminders = reminderReceiptControls(pair, { handle: () => handle, signal, active: () => active });
  const signed = presenceControls(pair, { handle: () => handle, signal, active: () => active && !signal.aborted,
    canSend: () => !!handle && consent.checked && purpose.value === 'send' });
  const error = h('p', { role: 'alert', testid: 'alert-error' });
  const status = h('p', { role: 'status', testid: 'alert-status' }, 'Off. No account is connected in this page.');
  const receipt = h('p', { class: 'receipt', testid: 'alert-sent-receipt' });
  const messages = h('div', { testid: 'alert-messages', 'aria-live': 'polite' });
  const field = (label, id, props = {}) => {
    const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', testid: id, ...props });
    return { input, el: h('label', {}, label, input) };
  };
  const purpose = h('select', { testid: 'alert-purpose' }, h('option', { value: 'send' }, `Send to ${pair.name}`), h('option', { value: 'receive' }, `Receive from ${pair.name}`));
  const actor = field('Your SubEtha account handle', 'alert-actor');
  const topic = field('The private topic, starting with @', 'alert-topic');
  const reader = field('Other person’s account ID (receiver ID for the original sending setup)', 'alert-reader');
  const token = field('Your SubEtha token for this page', 'alert-token', { type: 'password', maxlength: '515' });
  const inbox = h('input', { type: 'checkbox', testid: 'alert-inbox-owner' });
  const monthly = field('Monthly device spending limit in dollars per permission group (up to ten)', 'alert-monthly', { type: 'number', min: '0', max: '10', step: '0.01', value: '1' });
  const backgroundConsent = h('input', { type: 'checkbox', testid: 'alert-background-consent' });
  const backgroundStatus = h('p', { role: 'status', testid: 'alert-background-status' }, 'Background alerts are off until registration is confirmed.');
  const consent = h('input', { type: 'checkbox', testid: 'alert-consent' });
  const trusted = h('input', { type: 'checkbox', testid: 'alert-trusted' });
  const human = h('input', { type: 'checkbox', testid: 'alert-human-confirm' });
  const expected = field('Practice receipt read to you by your paired person', 'alert-expected-receipt', { maxlength: '26' });
  const actions = [];
  const run = fn => async () => {
    if (!active || signal.aborted) return;
    error.textContent = ''; actions.forEach(el => { el.disabled = true; });
    try { await fn(); }
    catch (e) { if (active && !signal.aborted) error.textContent = e.name === 'AbortError' ? 'This action stopped. Any send may already have reached the service.' : e.name === 'OperationError' ? 'This alert could not be opened. Slow down and check another way.' : (e.message || 'This check could not be completed. Try another way.'); }
    finally { if (active) { actions.forEach(el => { el.disabled = false; }); updateActions(); } }
  };
  const action = (label, id, fn) => {
    const el = button(label, run(fn), '', id); actions.push(el); return el;
  };
  const requireHandle = () => { if (!handle) throw new Error('Connect your account for this page first.'); return handle; };
  const showReceipt = result => {
    if (!active || signal.aborted) return;
    if (result.outcome === 'delivered') {
      lastReceipt = result.receiptId; human.checked = false;
      receipt.textContent = `Service receipt: ${lastReceipt}`;
      status.textContent = 'Saved by SubEtha. This does not prove anyone opened it. Read this receipt to your paired person.';
    } else status.textContent = 'The send is still unconfirmed. Do not assume nothing arrived.';
  };
  const connectWith = async useDba => {
    if (!consent.checked || !trusted.checked) throw new Error('Read the sharing details and check the topic together first.');
    const reuse = handle || selected;
    if (handle) { disconnectAlertProvider(handle); handle = null; }
    const secret = token.input.value.trim(); token.input.value = '';
    connectingDba = useDba;
    if (useDba && !frameBox.isConnected) document.body.append(frameBox);
    try {
      const config = { topic: topic.input.value.trim(), actorHandle: actor.input.value.trim(), purpose: purpose.value,
        readerAccountId: !inbox.checked && purpose.value === 'send' ? reader.input.value.trim() : null,
        ...(inbox.checked ? { topology: 'receiver-inbox', peerAccountId: reader.input.value.trim() } : {}) };
      const connected = await connectAlertProvider(pairId, config, secret, { revision,
        signal: useDba ? approvalController.signal : signal, handle: reuse,
        ...(useDba ? { dbaContainer: frameBox, monthlyDollars: Number(monthly.input.value) } : {}) });
      if (!active || signal.aborted) { disconnectAlertProvider(connected); frameBox.remove(); return; }
      handle = connected;
      const channel = await readAlertChannel(handle);
      if (active) status.textContent = channel.verified
        ? 'Practice was verified on this saved route. The account is connected for this page.'
        : 'Account checked. Finish a practice alert together before using this route.';
      if (active && connected.backgroundReview) {
        status.textContent += ' Some saved background registrations need setup again after this device approval changed. Review those receiving routes.';
        backgroundStatus.textContent = 'A saved background registration no longer matches this device. Review and enable it again; it is locally off.';
      }
      if (active && useDba) status.scrollIntoView({ block: 'nearest' });
    } finally { connectingDba = false; if (!active) { approvalController.abort(); frameBox.remove(); } }
  };
  const connect = action('I agree: check this account and route', 'alert-connect', () => connectWith(false));
  const signIn = action('Sign in with my DBA device', 'alert-dba-connect', () => connectWith(true));
  const quotePush = action('Check background alert price', 'alert-background-quote', async () => {
    if (!backgroundConsent.checked) throw new Error('Read and agree to the background alert details first.');
    const quote = await quoteBackgroundAlerts(requireHandle(), { revision, signal });
    if (active) backgroundStatus.textContent = `Delivery: ${(quote.delivery_usd_micros_per_message / 1000000).toFixed(6)} dollars per alert. Endpoint: ${(quote.endpoint_rent_usd_micros_per_day / 1000000).toFixed(6)} dollars per day. Review these prices, then enable.`;
  });
  const enablePush = action('I agree to this price: enable background alerts', 'alert-background-enable', async () => {
    await enableBackgroundAlerts(requireHandle(), { signal });
    if (active) backgroundStatus.textContent = 'Background subscription confirmed. Notifications say only Open P2PMFA. Delivery still depends on your browser and network.';
  });
  const removePush = action('Turn off background alerts and remove the service endpoint', 'alert-background-remove', async () => {
    await removeBackgroundEndpoint(requireHandle(), { signal });
    if (active) backgroundStatus.textContent = 'Background alerts are off. Service endpoint removal is confirmed.';
  });
  const practice = action('Send a practice alert', 'alert-send-practice', async () => showReceipt(await sendProviderAlert(requireHandle(), { practice: true, signal })));
  const previous = action('Check the previous send', 'alert-check-previous', async () => showReceipt(await checkPreviousProviderAlert(requireHandle(), { signal })));
  const confirm = action('Confirm they opened this practice', 'alert-confirm-sender', async () => {
    if (!human.checked || !lastReceipt) throw new Error('Ask your paired person to open this practice and read its receipt back.');
    await confirmProviderSender(requireHandle(), lastReceipt, { signal });
    if (active) status.textContent = 'Practice confirmed together. This sending route is ready for this page.';
  });
  const verify = action('Read and verify this practice', 'alert-verify-receiver', async () => {
    await verifyProviderReceiver(requireHandle(), expected.input.value.trim(), { signal });
    if (active) { status.textContent = 'Practice opened with this pair’s current key. Read the receipt back to your paired person.';
      messages.replaceChildren(note(`PRACTICE from ${pair.name}. No real help is being requested.`)); }
  });
  const send = action('Ask them to call me back', 'alert-send', async () => showReceipt(await sendProviderAlert(requireHandle(), { signal })));
  const poll = action('Check for alerts now', 'alert-poll', async () => {
    const result = await pollProviderAlerts(requireHandle(), { signal });
    if (active) messages.replaceChildren(...(result.received.length ? result.received.map(item => note(presenceMessage(item.event, pair.name))) : [note('No new alert was confirmed.')]));
    await signed.refresh();
  });
  const readSaved = action('Read saved alerts on this device', 'alert-read-saved', async () => {
    const target = handle || selected;
    if (!target) throw new Error('Choose a saved receiving route first.');
    const events = await readSavedProviderAlerts(target);
    if (active) messages.replaceChildren(...(events.length ? events.map(event => note(presenceMessage(event, pair.name))) : [note('No saved alert is current.')]));
    await signed.refresh();
  });
  const stop = button('Stop all app sharing', () => {
    selected = handle || selected; sharing.stopAll(); void stopBackgroundAlerts().catch(() => {}); token.input.value = ''; handle = null;
    status.textContent = 'App sharing is stopped. Set up again from a fresh page to reconnect.';
    updateActions();
  }, '', 'alert-stop');
  const backgroundStatement = DISCLOSURES.find(item => item.feature === 'background-alerts');
  const statement = DISCLOSURES.find(item => item.feature === 'circle-alerts');
  const sending = h('section', { hidden: true }, h('h2', {}, 'Practice sending'), practice, previous, receipt,
    h('label', {}, human, ' My paired person opened this practice and read this exact receipt back.'), confirm,
    h('h2', {}, 'After the practice check'), send);
  const receiving = h('section', { hidden: true }, h('h2', {}, 'Practice receiving'), expected.el, verify,
    h('h2', {}, 'After the practice check'), poll);
  function updateActions() {
    sending.hidden = !handle || purpose.value !== 'send'; receiving.hidden = !handle || purpose.value !== 'receive';
  }
  active = mount('Online alerts', back(`#/p/${pairId}`), h('h1', {}, `Online alerts with ${pair.name}`),
    note('Optional. Both people need their own SubEtha account. Manual checks work when you tap. Optional background browser alerts need a receiver-owned inbox and separate permission. There are no texts or calls. Keep another way to reach each other.'),
    note('For DBA sign-in, link your DBA account in SubEtha first. DBA keeps the device credential for this app’s origin. Leaving disconnects this page; it does not revoke that saved device.'),
    h('a', { href: `${SERVICES.dba}/app.html`, target: '_blank', rel: 'noopener noreferrer' }, 'Open DBA to manage or revoke this app’s device'),
    h('h2', {}, 'Set up together on a quiet day'),
    note('Call the number you already have, or meet in person. Check each other’s rotating words. Read the exact sender topic and receiver account ID to each other.'),
    link('Check this person’s words first', `#/p/${pairId}/check`),
    h('details', {}, h('summary', {}, 'Prepare a private topic and limited tokens'),
      note('In SubEtha, the sender prepares a separate private topic for this person. Allow only the receiver’s account and only browser polling. Keep messages for ten minutes. Set the message price limit to at most one cent.'),
      note('The sender’s token needs account-wide topic settings permission, plus publishing and reading for this topic. The receiver’s token needs reading for this topic. Set short expiry and spending limits. Do not use an account admin token. Revoke the token in SubEtha when finished.'),
      h('a', { href: SERVICES.subetha, target: '_blank', rel: 'noopener noreferrer' }, 'Open SubEtha')),
    h('h2', {}, 'What will leave this device'), h('p', {}, statement.summary),
    ...statement.sends.map(item => h('dl', {}, ...[['What', item.what], ['Who', item.to], ['How long', item.kept], ['Stop', item.stop]].flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)]))),
    h('label', {}, consent, ' I agree to these SubEtha requests using my own account.'),
    h('label', {}, trusted, ' We checked each other and compared this exact topic over a trusted callback or in person.'),
    saved.length > 0 && h('section', {}, h('h2', {}, 'Saved routes on this device'), ...saved.map(row => button(`Use saved ${row.providerBinding.purpose === 'send' ? 'sending' : 'receiving'} route ${row.providerBinding.topic}`, () => {
      if (handle) disconnectAlertProvider(handle); handle = null; selected = { id: row.id, generation: row.generation };
      inbox.checked = row.providerBinding.topology === 'receiver-inbox';
      purpose.value = row.providerBinding.purpose; actor.input.value = row.providerBinding.actorHandle;
      topic.input.value = row.providerBinding.topic; reader.input.value = row.providerBinding.peerAccountId || row.providerBinding.readerAccountId || '';
      token.input.value = ''; lastReceipt = null; receipt.textContent = '';
      status.textContent = 'Saved route selected. Enter your token again and agree before connecting.'; updateActions();
    }))),
    h('label', {}, 'Choose a direction', purpose),
    h('label', {}, inbox, ' Use a receiver-owned inbox for optional background alerts. The receiver pays push delivery and endpoint rent.'),
    actor.el, topic.el, reader.el, token.el, connect, monthly.el, signIn,
    status, error, stop, sending, receiving, readSaved, messages, signed.el, reminders.el,
    h('h2', {}, 'Optional background alerts'),
    h('p', {}, 'Background alerts need separate permission. Notifications say only Open P2PMFA. Your pair keys stay on this device.'),
    ...backgroundStatement.sends.map(item => h('dl', {}, ...Object.entries(item).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)]))),
    note('For a receiver-owned inbox, allow only the paired sender as publisher and reader, browser polling and Web Push, ten-minute retention and at most one cent per message. Sign in with DBA, finish the practice, then check the background price.'),
    h('label', {}, backgroundConsent, ' I agree to the background requests and generic notifications.'), backgroundStatus, quotePush, enablePush, removePush,
    note('Tokens stay in this page’s memory. Leaving, locking, reloading or stopping sharing disconnects them. Saved routes contain no token. Stopping cannot recall a send, remove a service wait or cancel a service reminder.'),
    action('Remove this saved route from this device', 'alert-remove', async () => {
      const old = handle || selected;
      if (!old) throw new Error('Choose a saved route first.');
      disconnectAlertProvider(old); await closeAlertChannel(old);
      handle = null; selected = null;
      if (active) status.textContent = 'Local route removed. Revoke its token and reader access in SubEtha too.';
    }));
  if (!active) return;
  void signed.refresh().catch(() => {});
  const signedTimer = setInterval(() => { void signed.refresh().catch(() => {}); }, 3000);
  onLeave(() => clearInterval(signedTimer));
  for (const input of [purpose, inbox, actor.input, topic.input, reader.input]) input.addEventListener('change', () => {
    if (handle) disconnectAlertProvider(handle); handle = null; selected = null; lastReceipt = null; human.checked = false;
    receipt.textContent = ''; status.textContent = 'Route changed. Connect this account again before using it.'; updateActions();
  });
  onLeave(() => {
    active = false; controller.abort(); token.input.value = ''; if (handle) disconnectAlertProvider(handle);
    if (!connectingDba || !document.hidden) { approvalController.abort(); frameBox.remove(); }
  });
  const unsubscribe = sharing.subscribe(state => {
    if (active && (state.stopped || state.revision !== revision)) {
      selected = handle || selected; handle = null; token.input.value = ''; updateActions();
      status.textContent = 'App sharing is stopped. Reopen setup to reconnect.';
      backgroundStatus.textContent = 'Background alerts are stopped on this device. Remove any provider endpoint to confirm service-side cancellation and stop rent.';
    }
  });
  const hide = () => { if (document.hidden && !connectingDba) {
    controller.abort(); token.input.value = ''; if (handle) disconnectAlertProvider(handle);
    if (active) status.textContent = 'This page disconnected while hidden. Reopen setup to enter your token again.';
  } };
  document.addEventListener('visibilitychange', hide);
  onLeave(() => { unsubscribe(); document.removeEventListener('visibilitychange', hide); });
  await reminders.refresh().catch(() => {});
}
