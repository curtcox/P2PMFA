/** Service-worker inbox: local crypto/storage only. No credentials, frames or remote requests. */
import { STORES, tableTransaction } from './store.js';
import { receivePairedMessage } from './paired-message.js';
import { applyPresenceIncoming } from './presence-state.js';
import { ALERT_INBOX_LIMIT, ALERT_REPLAY_LIMIT } from './alert-storage.js';
import { incoming } from './core/protocol.js';

const TABLES = [STORES.alertPush, STORES.alertChannels, STORES.pairs, STORES.alertInbox, STORES.alertReplay, STORES.alertMeta, STORES.presence];
const now = () => Math.floor(Date.now() / 1000);

export const pushTransaction = (work) => tableTransaction(TABLES, (state) => work({ ...state, time: now() }),
  { message: 'Background settings could not be saved' });

function active(state, id, time) {
  const config = state.tables.alertPush.get(id), global = state.tables.alertPush.get('state');
  const channel = state.tables.alertChannels.get(id), pair = state.tables.pairs.get(channel?.pairId);
  if (!config?.enabled || !global?.enabled || config.revision !== global.revision ||
      !channel?.verified || channel.revoked || channel.generation !== config.generation || channel.sharingRevision !== config.revision ||
      channel.providerBinding?.topology !== 'receiver-inbox' || channel.providerBinding.purpose !== 'receive' ||
      !pair?.secret || !['a', 'b'].includes(pair.role) || (pair.epoch ?? 0) !== channel.epoch ||
      channel.direction !== incoming(pair) || time < (state.tables.alertMeta.get('clock')?.at ?? 0)) return null;
  return { channel, pair };
}

export async function disablePushRecords() {
  return pushTransaction(state => {
    state.put('alertPush', { id: 'state', enabled: false });
    for (const config of state.tables.alertPush.values()) if (config.id !== 'state' && config.enabled) {
      state.put('alertPush', { ...config, enabled: false, status: 'stopped' });
    }
  });
}

export async function stopWorkerPush(registration) {
  await disablePushRecords();
  const notifications = await registration.getNotifications({ tag: 'p2pmfa-alert' });
  notifications.forEach(notification => notification.close());
  const subscription = await registration.pushManager?.getSubscription();
  if (subscription) await subscription.unsubscribe();
}

/** Authenticate and commit before showing a generic notification. Never decrypt a name. */
export async function handleAlertPush(text, registration) {
  try {
    if (typeof text !== 'string' || text.length > 4096) return false;
    const value = JSON.parse(text);
    if (!value || Object.keys(value).sort().join(',') !== 'event,expires,id,message,route,time,topic' || value.event !== 'message' ||
        typeof value.topic !== 'string' || typeof value.message !== 'string' || value.message.length > 1024 ||
        !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value.id) ||
        !Number.isSafeInteger(value.time) || !Number.isSafeInteger(value.expires) || value.expires <= now() ||
        value.route?.mode !== 'all' || JSON.stringify(value.route.allow) !== '["poll","webpush"]') return false;
    const candidates = await pushTransaction(state => [...state.tables.alertChannels.values()]
      .filter(row => row.providerBinding?.topic === value.topic && active(state, row.id, now()))
      .map(row => ({ ...active(state, row.id, now()), id: row.id })));
    for (const candidate of candidates) {
      let claimed;
      try {
        await receivePairedMessage(candidate.pair.secret, candidate.channel, candidate.pair, value.message, { now, claim: (id, expires, authenticated) => pushTransaction(state => {
          const current = active(state, candidate.id, now());
          if (!current || current.channel.generation !== candidate.channel.generation || expires <= now()) return false;
          for (const table of ['alertInbox', 'alertReplay']) for (const row of state.tables[table].values()) if (row.expires <= now()) state.remove(table, row.id);
          if (state.tables.alertReplay.has(id) || state.tables.alertInbox.size >= ALERT_INBOX_LIMIT || state.tables.alertReplay.size >= ALERT_REPLAY_LIMIT) return false;
          if (authenticated?.phase) {
            if (current.pair.presence?.binding !== candidate.pair.presence?.binding) return false;
            applyPresenceIncoming(state, current.channel, authenticated);
          }
          state.put('alertMeta', { id: 'clock', at: now() });
          state.put('alertReplay', { id, expires });
          state.put('alertInbox', { id, channel: candidate.id, envelope: value.message, received: now(), expires, read: false, push: true });
          claimed = id; return true;
        }) });
      } catch { continue; }
      if (!claimed || !await pushTransaction(state => Boolean(active(state, candidate.id, now())))) continue;
      await registration.showNotification('Open P2PMFA', { body: 'Open the app to check a new alert.', tag: 'p2pmfa-alert',
        icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { pairId: candidate.channel.pairId } });
      // A stop racing an asynchronous browser notification must close the late result too.
      if (!await pushTransaction(state => Boolean(active(state, candidate.id, now())))) {
        (await registration.getNotifications({ tag: 'p2pmfa-alert' })).forEach(notification => notification.close());
      }
      return true;
    }
  } catch { /* Malformed, unauthenticated, stopped or failed storage: no positive notification. */ }
  return false;
}
