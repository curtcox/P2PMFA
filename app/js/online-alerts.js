/** Explicit, tab-only signing sessions. Background receiving is separate; no credentials are saved here. */
import { getPair } from './store.js';
import { fromHex } from './core/bytes.js';
import { openDbaFrame, subethaDeviceGrants, verifiesSubethaConnection } from './providers/dba-frame.js';
import { pushTransaction } from './push-inbox.js';
import { createProviderHttp } from './providers/http.js';
import { sharing } from './sharing.js';
import { alertNow, createAlertChannel, readAlertChannel, readLocalAlertChannel, verifyAlertChannel, allProviderAlertChannels } from './alert-storage.js';
import { queueOutgoingAlert, listAlertOutbox } from './alert-outbox.js';
import { queueCallbackAlert } from './callback-outbox.js';
import { queuePresenceIntent } from './presence-intents.js';
import { storeIncomingAlert, listAlertInbox, openInboxAlert } from './alert-inbox.js';
import { dispatchOutgoingAlert, reconcileOutgoingAlert, receiveIncomingAlerts } from './alert-dispatch.js';
import { createSubethaAdapter } from './providers/subetha.js';
import { reminderEnvelopeFor } from './providers/reminder-receipt.js';
import { createSubethaSetup, RECEIPT_ID, subscriptionBinding } from './providers/subetha-setup.js';

const sessions = new Map();
export function disconnectAlertProvider(handle) {
  const session = sessions.get(handle?.id);
  session?.controller.abort();
  session?.frame?.disconnect();
  sessions.delete(handle?.id);
}
export function disconnectAllAlertProviders() {
  for (const session of sessions.values()) { session.controller.abort(); session.frame?.disconnect(); }
  sessions.clear();
}
sharing.subscribe(state => {
  for (const [id, session] of sessions) if (state.stopped || state.revision !== session.revision) disconnectAlertProvider({ id });
});
globalThis.window?.addEventListener('pagehide', disconnectAllAlertProviders);

async function current(handle, purpose, signal) {
  signal.throwIfAborted();
  const session = sessions.get(handle?.id);
  if (!session || session.handle.generation !== handle.generation || session.controller.signal.aborted) throw new Error('Enter your token again for this tab.');
  const channel = await readAlertChannel(handle);
  if (purpose && channel.providerBinding?.purpose !== purpose) throw new Error('Choose the matching send or receive setup.');
  const pair = await getPair(channel.pairId);
  if (!pair?.secret || pair.role !== session.role || (pair.epoch ?? 0) !== channel.epoch) throw new Error('This pair changed. Set alerts up again.');
  return { session, channel, pair, signal: AbortSignal.any([signal, session.controller.signal]) };
}

/** Caller must show the full disclosure and obtain explicit consent before calling. */
export async function connectAlertProvider(pairId, config, token, { revision, signal, handle = null, dbaContainer = null, monthlyDollars = 1, foregroundOnly = false }) {
  if (!signal || signal.aborted) throw new DOMException('Setup was stopped', 'AbortError');
  const binding = subscriptionBinding(config);
  if (!dbaContainer && (typeof token !== 'string' || !/^se_[A-Za-z0-9_-]{20,512}$/.test(token))) throw new Error('Enter a SubEtha token from your own account.');
  const pair = await getPair(pairId);
  if (!pair?.secret || !['a', 'b'].includes(pair.role)) throw new Error('Pair with this person before setting up alerts.');
  sharing.allow('circle-alerts', 'own-account', revision);
  const controller = new AbortController();
  const combined = AbortSignal.any([signal, controller.signal]);
  // Tokens are held only by this closure. They never enter a URL, database or journal.
  let frame = null;
  const options = dbaContainer ? await (async () => {
    const ownInboxes = foregroundOnly ? [] : (await allProviderAlertChannels()).filter(row => row.verified && row.providerBinding.actorHandle === binding.actorHandle && row.providerBinding.topology === 'receiver-inbox' && row.providerBinding.purpose === 'receive').map(row => row.providerBinding.topic);
    const receiving = binding.purpose === 'receive' && binding.topology === 'receiver-inbox';
    const grants = subethaDeviceGrants([...new Set(receiving ? [...ownInboxes, binding.topic] : [binding.topic])], { receive: receiving && !foregroundOnly, readOnly: binding.purpose === 'receive', monthlyDollars });
    if (!receiving && ownInboxes.length) grants.push(...subethaDeviceGrants(ownInboxes, { receive: true, monthlyDollars }));
    frame = await sharing.run('circle-alerts', ({ signal: consentSignal }) => openDbaFrame(dbaContainer, grants,
      { signal: AbortSignal.any([combined, consentSignal]),
        ...(foregroundOnly ? { validateConnection: connection => verifiesSubethaConnection(connection, grants) } : {}) }));
    return { signedTransport: (url, init) => frame.request(url, init) };
  })() : { authorize: async ({ provider }) => {
    combined.throwIfAborted();
    if (provider !== 'subetha') throw new Error('This token is only for SubEtha.');
    return `Bearer ${token}`;
  } };
  let backgroundReview = 0;
  const setup = createSubethaSetup(binding, options);
  try {
    if ((binding.topology === 'receiver-inbox') === (binding.purpose === 'receive')) await setup.check({ signal: combined });
    else await setup.identity({ signal: combined });
    if (frame) backgroundReview = await reviewBackgroundDevice(binding.actorHandle, options, combined);
    combined.throwIfAborted();
    if (sharing.state().revision !== revision) throw new Error('Sharing settings changed. Read the disclosure again.');
    if (handle) {
      const saved = await readAlertChannel(handle);
      if (saved.pairId !== pairId || JSON.stringify(saved.providerBinding) !== JSON.stringify(binding)) throw new Error('The saved alert route changed. Set it up again.');
    } else {
      const direction = binding.purpose === 'send' ? (pair.role === 'a' ? 'a2b' : 'b2a') : (pair.role === 'a' ? 'b2a' : 'a2b');
      handle = await createAlertChannel({ pairId: fromHex(pairId), epoch: pair.epoch ?? 0, direction }, { providerBinding: binding });
    }
    combined.throwIfAborted();
    disconnectAlertProvider(handle);
    const transport = createSubethaAdapter(binding, options);
    // Immutable binding is checked by the dispatcher before every mailbox operation.
    const adapter = { ...transport, binding };
    sessions.set(handle.id, { handle: { ...handle }, adapter, setup, controller, revision, role: pair.role, frame, options });
    return { ...handle, ...(backgroundReview ? { backgroundReview } : {}) };
  } catch (error) { controller.abort(); frame?.disconnect(); throw error; }
}

export async function sendProviderAlert(handle, { practice = false, signal }) {
  const ctx = await current(handle, 'send', signal);
  if (!practice && !ctx.channel.verified) throw new Error('Finish the practice check together first.');
  if (!ctx.channel.providerBinding.topology) await ctx.session.setup.check({ signal: ctx.signal });
  // An unresolved attempt must be reconciled by the separate read-only action.
  const unresolved = (await listAlertOutbox()).find(row => row.channel === handle.id && ['queued', 'unconfirmed'].includes(row.state) && !row.cancelled);
  if (unresolved) throw new Error('Check the previous send before sending another alert.');
  const created = alertNow();
  const row = practice ? await queueOutgoingAlert(handle, ctx.pair.secret,
    { created, expires: created + 600, reason: 'asked-to-wait', practice }, { operationId: crypto.randomUUID() })
    : await queueCallbackAlert(handle, ctx.pair.secret);
  if (row.state === 'delivered') return { outcome: 'delivered', receiptId: row.receiptId, alreadyConfirmed: true };
  if (row.state !== 'queued') throw new Error('Check the previous send before asking again.');
  return await dispatchOutgoingAlert(handle, row.id, ctx.session.adapter, { signal: ctx.signal }) || { outcome: 'unknown' };
}

export async function checkPreviousProviderCallback(handle, { signal }) {
  const ctx = await current(handle, 'send', signal);
  const rows = (await listAlertOutbox()).filter(row => row.channel === handle.id && row.practice === false && !row.protocol)
    .sort((a, b) => b.queued - a.queued || b.id.localeCompare(a.id));
  const row = rows[0];
  if (!row) throw new Error('There is no saved callback request on this route.');
  if (row.state === 'queued') throw new Error('The saved request was not sent. Use another way to reach your person.');
  return reconcileOutgoingAlert(handle, row.id, ctx.session.adapter, { signal: ctx.signal });
}

/** Transport receipt is separate from the pinned peer's signed answer. */
export async function sendProviderPresence(handle, { signal, ...intent }) {
  const ctx = await current(handle, 'send', signal);
  if (!ctx.channel.verified) throw new Error('Finish the practice check together first.');
  if (!ctx.channel.providerBinding.topology) await ctx.session.setup.check({ signal: ctx.signal });
  const row = await queuePresenceIntent(handle, { ...intent, signal: ctx.signal });
  if (row.state === 'delivered') return { outcome: 'delivered', receiptId: row.receiptId, alreadyConfirmed: true };
  if (row.state !== 'queued') throw new Error('This signed message is unconfirmed. Check its saved receipt; do not send it again.');
  return await dispatchOutgoingAlert(handle, row.id, ctx.session.adapter, { signal: ctx.signal }) || { outcome: 'unknown' };
}

/** Exact signed-message recovery never selects a callback or another question's receipt. */
export async function checkProviderPresenceMessage(handle, messageId, { signal }) {
  const ctx = await current(handle, 'send', signal);
  const row = (await listAlertOutbox()).find(row => row.id === messageId && row.channel === handle.id && row.protocol === 'presence' &&
    row.keyBinding === ctx.pair.presence?.binding);
  if (!row) throw new Error('Choose this signed message’s original sending route.');
  if (row.state === 'queued') throw new Error('This signed message was not sent. Use another way to check.');
  return reconcileOutgoingAlert(handle, row.id, ctx.session.adapter, { signal: ctx.signal });
}

export async function checkPreviousProviderAlert(handle, { signal }) {
  const ctx = await current(handle, 'send', signal);
  const rows = (await listAlertOutbox()).filter(row => row.channel === handle.id).sort((a, b) => b.queued - a.queued || b.id.localeCompare(a.id));
  const row = rows.find(item => item.state === 'unconfirmed' && !item.cancelled) || rows[0];
  if (!row) throw new Error('There is no previous send on this route.');
  if (row.state === 'queued') throw new Error('The previous alert was not sent. Set up a fresh route before trying again.');
  return reconcileOutgoingAlert(handle, row.id, ctx.session.adapter, { signal: ctx.signal });
}

/** Read only: a Cronly dispatch claim alone cannot confirm SubEtha storage. */
export async function readProviderReminderReceipt(handle, row, { signal }) {
  handle = { ...handle }; row = { ...row, handle: { ...row.handle }, input: { ...row.input } };
  const ctx = await current(handle, 'send', signal);
  if (!ctx.channel.verified || row.handle?.id !== handle.id || row.handle.generation !== handle.generation ||
      row.pairId !== ctx.channel.pairId || row.epoch !== ctx.channel.epoch) throw new Error('Choose this reminder’s original verified sending route.');
  const outgoing = await reminderEnvelopeFor(row, ctx.channel.providerBinding);
  const adapter = createSubethaAdapter(ctx.channel.providerBinding, { ...ctx.session.options, feature: 'reminders' });
  const result = await adapter.reconcile(outgoing, { signal: ctx.signal });
  return { result, signal: ctx.signal };
}

export async function confirmProviderSender(handle, receiptId, { signal }) {
  const ctx = await current(handle, 'send', signal);
  const row = (await listAlertOutbox()).find(item => item.channel === handle.id && item.practice === true && item.state === 'delivered' && item.receiptId === receiptId && item.expires > alertNow());
  if (!row) throw new Error('Send a fresh practice alert and confirm its receipt together.');
  ctx.signal.throwIfAborted();
  await verifyAlertChannel(handle, { receiptId }, { signal: ctx.signal });
}

export async function verifyProviderReceiver(handle, receiptId, { signal }) {
  if (typeof receiptId !== 'string' || !RECEIPT_ID.test(receiptId)) throw new Error('Enter the practice receipt from your paired person.');
  const ctx = await current(handle, 'receive', signal);
  if (ctx.channel.providerBinding.topology === 'receiver-inbox') await ctx.session.setup.check({ signal: ctx.signal });
  const messages = await ctx.session.adapter.poll({ signal: ctx.signal });
  const found = messages.filter(item => item.id === receiptId);
  if (found.length !== 1) throw new Error('That practice receipt is not confirmed on this topic.');
  // Recover a crash after the durable inbox commit but before setup was marked verified.
  const prior = (await listAlertInbox(handle)).find(row => row.envelope === found[0].envelope);
  const stored = prior
    ? { id: prior.id, event: await openInboxAlert(handle, prior.id, ctx.pair.secret) }
    : await storeIncomingAlert(handle, ctx.pair.secret, found[0].envelope, { signal: ctx.signal });
  if (!stored.event.practice || stored.event.phase) throw new Error('This is not a route practice alert. Ask for a fresh practice.');
  ctx.signal.throwIfAborted();
  await verifyAlertChannel(handle, { inboxId: stored.id }, { signal: ctx.signal });
  return stored;
}

export async function pollProviderAlerts(handle, { signal }) {
  const ctx = await current(handle, 'receive', signal);
  if (!ctx.channel.verified) throw new Error('Finish the practice check together first.');
  if (ctx.channel.providerBinding.topology === 'receiver-inbox') await ctx.session.setup.check({ signal: ctx.signal });
  return receiveIncomingAlerts(handle, ctx.pair.secret, ctx.session.adapter, { signal: ctx.signal });
}

/** Saved ciphertext can still be opened locally after stop, without a token or request. */
export async function readSavedProviderAlerts(handle) {
  const channel = await readLocalAlertChannel(handle);
  const pair = await getPair(channel.pairId);
  const rows = await listAlertInbox(handle);
  const events = [];
  for (const row of rows) events.push((await openInboxAlert(handle, row.id, pair.secret)));
  return events;
}

/** The background registrar uses this tab's signing frame, never a persisted credential. */
export async function providerDeviceSession(handle, { signal }) {
  const ctx = await current(handle, 'receive', signal);
  if (!ctx.channel.verified || ctx.channel.providerBinding.topology !== 'receiver-inbox' || !ctx.session.frame) {
    throw new Error('Verify a receiver-owned inbox and sign in with DBA first.');
  }
  await ctx.session.setup.check({ signal: ctx.signal });
  return { channel: ctx.channel, request: (url, options) => ctx.session.frame.request(url, options), signal: ctx.signal };
}

/** A wider DBA enrollment can replace its device key. Never leave old endpoints labelled active. */
async function reviewBackgroundDevice(actorHandle, options, signal) {
  const previous = await pushTransaction(state => [...state.tables.alertPush.values()].filter(row => row.enabled && row.id !== 'state' &&
    state.tables.alertChannels.get(row.id)?.providerBinding?.actorHandle === actorHandle));
  if (!previous.length) return 0;
  let endpoints = [];
  try {
    const listed = await createProviderHttp('subetha', { ...options, feature: 'background-alerts' })('/v1/endpoints', { signal });
    if (Array.isArray(listed?.endpoints)) endpoints = listed.endpoints;
  } catch { signal.throwIfAborted(); }
  return pushTransaction(state => {
    signal.throwIfAborted(); let count = 0;
    for (const old of previous) {
      const current = state.tables.alertPush.get(old.id);
      if (!current?.enabled || current.endpointId !== old.endpointId) continue;
      if (!endpoints.some(ep => ep.id === old.endpointId && ep.owner_device === old.ownerDevice && ep.subscriptions?.some(sub => sub.topic === old.topic))) {
        state.put('alertPush', { ...current, enabled: false, status: 'needs-review' }); count++;
      }
    }
    return count;
  });
}
