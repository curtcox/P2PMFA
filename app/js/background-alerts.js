/** Explicit Web Push registration. Browser delivery survives page closure; no token is stored. */
import { FEATURES } from './disclosures.js';
import { sharing } from './sharing.js';
import { disconnectAllAlertProviders, providerDeviceSession } from './online-alerts.js';
import { createProviderHttp } from './providers/http.js';
import { fromBase64Url, toBase64Url } from './core/bytes.js';
import { pushTransaction, disablePushRecords, stopWorkerPush } from './push-inbox.js';

const quotes = new Map();
const ENDPOINT = /^ep_[0-9A-HJKMNP-TV-Z]{26}$/;
const priceFields = ['delivery_usd_micros_per_message', 'endpoint_rent_usd_micros_per_day'];
const prices = value => {
  if (!value || priceFields.some(key => typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0 || value[key] > 10000)) throw new Error('Background alert price is not confirmed or exceeds one cent.');
  return Object.fromEntries(priceFields.map(key => [key, value[key]]));
};

export async function stopBackgroundAlerts() {
  quotes.clear();
  await disablePushRecords();
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration) await stopWorkerPush(registration);
}

/** This app holds one DBA permission at a time. Call before asking for another: alert routes using it stop. */
export async function stopAlertConnections() {
  await stopBackgroundAlerts();
  disconnectAllAlertProviders();
}

sharing.subscribe(state => {
  if (state.stopped || state.choices[FEATURES.backgroundAlerts] !== 'own-account') {
    navigator.serviceWorker?.controller?.postMessage({ type: 'p2pmfa-stop-background' });
    void stopBackgroundAlerts().catch(() => {});
  }
});

export async function initializeBackgroundAlerts() {
  if (sharing.mode(FEATURES.backgroundAlerts) !== 'own-account') await stopBackgroundAlerts();
}

async function session(handle, signal) {
  const ctx = await providerDeviceSession(handle, { signal });
  const request = createProviderHttp('subetha', { signedTransport: ctx.request, feature: FEATURES.backgroundAlerts });
  return { ...ctx, request };
}

export async function quoteBackgroundAlerts(handle, { revision, signal }) {
  if (!('Notification' in globalThis) || !navigator.serviceWorker || !('PushManager' in globalThis)) throw new Error('This browser does not offer background alerts. Keep using manual checks.');
  sharing.allow(FEATURES.backgroundAlerts, 'own-account', revision);
  const permission = Notification.requestPermission(); // Must run directly from the person's click.
  if (await permission !== 'granted') throw new Error('Notifications were not allowed. Background alerts are off.');
  const ctx = await session(handle, signal);
  const config = await ctx.request('/v1/config', { signal: ctx.signal });
  const key = typeof config?.vapid_public_key === 'string' && fromBase64Url(config.vapid_public_key);
  if (!key || key.length !== 65 || key[0] !== 4 || toBase64Url(key) !== config.vapid_public_key) throw new Error('SubEtha has no confirmed browser notification key.');
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  const currentKey = subscription?.options?.applicationServerKey;
  if (subscription && (!currentKey || toBase64Url(new Uint8Array(currentKey)) !== config.vapid_public_key)) throw new Error('Turn off the old background connection before changing its service key.');
  ctx.signal.throwIfAborted();
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const address = JSON.stringify(subscription.toJSON());
  if (address.length > 4096) throw new Error('The browser notification address is too large.');
  const body = { kind: 'webpush', address, topics: [ctx.channel.providerBinding.topic], name: 'P2PMFA browser alerts' };
  const quote = prices(await ctx.request('/v1/endpoints?dry_run=1', { method: 'POST', body, signal: ctx.signal }));
  ctx.signal.throwIfAborted();
  quotes.set(handle.id, { body, quote, revision, generation: handle.generation, at: Date.now() });
  return quote;
}

export async function enableBackgroundAlerts(handle, { signal }) {
  const ctx = await session(handle, signal), pending = quotes.get(handle.id);
  if (!pending || pending.generation !== handle.generation || pending.revision !== sharing.state().revision || Date.now() - pending.at > 300000) throw new Error('Check the background price again before enabling it.');
  await pushTransaction(state => {
    state.put('alertPush', { id: handle.id, generation: handle.generation, revision: pending.revision, enabled: false, status: 'unconfirmed' });
  });
  const created = await ctx.request('/v1/endpoints', { method: 'POST', body: pending.body, signal: ctx.signal, accepted: [200, 201] });
  const quote = prices(created);
  if (priceFields.some(key => quote[key] !== pending.quote[key]) || !ENDPOINT.test(created.id) ||
      typeof created.owner_device !== 'string' || !created.owner_device.startsWith('dba:') || created.kind !== 'webpush') throw new Error('Background registration was not confirmed. Check it in SubEtha.');
  const listed = await ctx.request('/v1/endpoints', { signal: ctx.signal });
  const found = listed?.endpoints?.filter(item => item.id === created.id);
  if (!Array.isArray(found) || found.length !== 1 || found[0].owner_device !== created.owner_device || found[0].kind !== 'webpush' ||
      !Array.isArray(found[0].subscriptions) || !found[0].subscriptions.some(sub => sub.topic === ctx.channel.providerBinding.topic)) throw new Error('Background subscription readback was not confirmed.');
  ctx.signal.throwIfAborted();
  await pushTransaction(state => {
    ctx.signal.throwIfAborted();
    const channel = state.tables.alertChannels.get(handle.id), consent = sharing.state();
    if (!channel?.verified || channel.revoked || channel.generation !== handle.generation || channel.sharingRevision !== pending.revision ||
        consent.revision !== pending.revision || sharing.mode(FEATURES.backgroundAlerts, consent) !== 'own-account') throw new Error('Sharing settings changed. Background alerts are off.');
    state.put('alertPush', { id: 'state', enabled: true, revision: pending.revision });
    state.put('alertPush', { id: handle.id, enabled: true, status: 'active', generation: handle.generation, revision: pending.revision,
      endpointId: created.id, ownerDevice: created.owner_device, topic: channel.providerBinding.topic });
  });
  quotes.delete(handle.id);
  return { endpointId: created.id };
}

/** Disable the browser first. A lost DELETE cannot be reported as remote cancellation. */
export async function removeBackgroundEndpoint(handle, { signal }) {
  const ctx = await session(handle, signal);
  const config = await pushTransaction(state => state.tables.alertPush.get(handle.id));
  await stopBackgroundAlerts();
  if (!ENDPOINT.test(config?.endpointId)) throw new Error('No confirmed endpoint is saved. Check pending registrations in SubEtha.');
  try {
    await ctx.request(`/v1/endpoints/${config.endpointId}`, { method: 'DELETE', signal: ctx.signal });
    const listed = await ctx.request('/v1/endpoints', { signal: ctx.signal });
    if (!Array.isArray(listed?.endpoints) || listed.endpoints.some(item => item.id === config.endpointId)) throw new Error();
  } catch {
    throw new Error('Local alerts are off. Service removal is not confirmed; check SubEtha for ongoing charges.');
  }
  return { removed: true };
}
