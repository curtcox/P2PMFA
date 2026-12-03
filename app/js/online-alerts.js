/** Explicit, tab-only provider sessions. No timers, background receivers or saved credentials. */
import { getPair } from './store.js';
import { fromHex } from './core/bytes.js';
import { sharing } from './sharing.js';
import { alertNow, createAlertChannel, readAlertChannel, readLocalAlertChannel, verifyAlertChannel } from './alert-storage.js';
import { queueOutgoingAlert, listAlertOutbox } from './alert-outbox.js';
import { storeIncomingAlert, listAlertInbox, openInboxAlert } from './alert-inbox.js';
import { dispatchOutgoingAlert, reconcileOutgoingAlert, receiveIncomingAlerts } from './alert-dispatch.js';
import { createSubethaAdapter } from './providers/subetha.js';
import { createSubethaSetup, RECEIPT_ID, subscriptionBinding } from './providers/subetha-setup.js';

const sessions = new Map();
export function disconnectAlertProvider(handle) {
  const session = sessions.get(handle?.id);
  session?.controller.abort();
  sessions.delete(handle?.id);
}
export function disconnectAllAlertProviders() {
  for (const session of sessions.values()) session.controller.abort();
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
export async function connectAlertProvider(pairId, config, token, { revision, signal, handle = null }) {
  if (!signal || signal.aborted) throw new DOMException('Setup was stopped', 'AbortError');
  const binding = subscriptionBinding(config);
  if (typeof token !== 'string' || !/^se_[A-Za-z0-9_-]{20,512}$/.test(token)) throw new Error('Enter a SubEtha token from your own account.');
  const pair = await getPair(pairId);
  if (!pair?.secret || !['a', 'b'].includes(pair.role)) throw new Error('Pair with this person before setting up alerts.');
  sharing.allow('circle-alerts', 'own-account', revision);
  const controller = new AbortController();
  const combined = AbortSignal.any([signal, controller.signal]);
  // Tokens are held only by this closure. They never enter a URL, database or journal.
  const options = { authorize: async ({ provider }) => {
    combined.throwIfAborted();
    if (provider !== 'subetha') throw new Error('This token is only for SubEtha.');
    return `Bearer ${token}`;
  } };
  const setup = createSubethaSetup(binding, options);
  if (binding.purpose === 'send') await setup.check({ signal: combined });
  else await setup.identity({ signal: combined });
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
  sessions.set(handle.id, { handle: { ...handle }, adapter, setup, controller, revision, role: pair.role });
  return { ...handle };
}

export async function sendProviderAlert(handle, { practice = false, signal }) {
  const ctx = await current(handle, 'send', signal);
  if (!practice && !ctx.channel.verified) throw new Error('Finish the practice check together first.');
  await ctx.session.setup.check({ signal: ctx.signal });
  // An unresolved attempt must be reconciled by the separate read-only action.
  const unresolved = (await listAlertOutbox()).find(row => row.channel === handle.id && ['queued', 'unconfirmed'].includes(row.state) && !row.cancelled);
  if (unresolved) throw new Error('Check the previous send before sending another alert.');
  const created = alertNow();
  const row = await queueOutgoingAlert(handle, ctx.pair.secret,
    { created, expires: created + 600, reason: 'asked-to-wait', practice }, { operationId: crypto.randomUUID() });
  return dispatchOutgoingAlert(handle, row.id, ctx.session.adapter, { signal: ctx.signal });
}

export async function checkPreviousProviderAlert(handle, { signal }) {
  const ctx = await current(handle, 'send', signal);
  const rows = (await listAlertOutbox()).filter(row => row.channel === handle.id).sort((a, b) => b.queued - a.queued || b.id.localeCompare(a.id));
  const row = rows.find(item => item.state === 'unconfirmed' && !item.cancelled) || rows[0];
  if (!row) throw new Error('There is no previous send on this route.');
  if (row.state === 'queued') throw new Error('The previous alert was not sent. Set up a fresh route before trying again.');
  return reconcileOutgoingAlert(handle, row.id, ctx.session.adapter, { signal: ctx.signal });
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
  const messages = await ctx.session.adapter.poll({ signal: ctx.signal });
  const found = messages.filter(item => item.id === receiptId);
  if (found.length !== 1) throw new Error('That practice receipt is not confirmed on this topic.');
  // Recover a crash after the durable inbox commit but before setup was marked verified.
  const prior = (await listAlertInbox(handle)).find(row => row.envelope === found[0].envelope);
  const stored = prior
    ? { id: prior.id, event: await openInboxAlert(handle, prior.id, ctx.pair.secret) }
    : await storeIncomingAlert(handle, ctx.pair.secret, found[0].envelope);
  if (!stored.event.practice) throw new Error('This is not a practice alert. Ask for a fresh practice.');
  ctx.signal.throwIfAborted();
  await verifyAlertChannel(handle, { inboxId: stored.id }, { signal: ctx.signal });
  return stored;
}

export async function pollProviderAlerts(handle, { signal }) {
  const ctx = await current(handle, 'receive', signal);
  if (!ctx.channel.verified) throw new Error('Finish the practice check together first.');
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
