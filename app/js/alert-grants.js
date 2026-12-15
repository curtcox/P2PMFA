/**
 * The permissions every alert page asks DBA for. DBA keeps one approval per app, so each page asks
 * for all of this account's verified saved routes: switching pages or directions then needs no
 * new approval. DBA compares each requested group with one approved group, so kinds never share one.
 */
import { alertTransaction } from './alert-storage.js';
import { pushTransaction } from './push-inbox.js';
import { subethaDeviceGrants } from './providers/dba-frame.js';

const ownInbox = binding => binding.topology === 'receiver-inbox' && binding.purpose === 'receive';

/** Verified, current routes on one account. `background` marks an inbox with alerts on in this browser. */
export async function savedRoutes(actorHandle) {
  const rows = await alertTransaction(state => [...state.tables.alertChannels.values()].filter(row =>
    row.verified && !row.revoked && row.providerBinding?.actorHandle === actorHandle &&
    state.tables.pairs.has(row.pairId) && (state.tables.pairs.get(row.pairId).epoch ?? 0) === row.epoch));
  const enabled = await pushTransaction(state => [...state.tables.alertPush.values()]
    .filter(row => row.enabled && row.id !== 'state').map(row => row.id));
  return rows.map(row => ({ binding: row.providerBinding, background: enabled.includes(row.id) }));
}

/** What this one route needs. An approval that leaves this out cannot be used for it. */
export const routeGrants = (binding, options) =>
  subethaDeviceGrants([binding.topic], { ...options, readOnly: binding.purpose === 'receive' });

/** This route and every other saved one. Full setup asks for inbox notifications; short pages keep only those in use. */
export function approvalGrants(binding, routes, { foregroundOnly = false, monthlyDollars } = {}) {
  const groups = { notify: new Set(), inbox: new Set(), read: new Set(), send: new Set() };
  for (const route of [{ binding, background: false }, ...routes]) {
    const own = ownInbox(route.binding);
    const kind = own && (route.background || !foregroundOnly) ? 'notify' : own ? 'inbox' : route.binding.purpose === 'receive' ? 'read' : 'send';
    groups[kind].add(route.binding.topic);
  }
  for (const topic of groups.notify) groups.inbox.delete(topic);
  return Object.entries(groups).filter(([, topics]) => topics.size).flatMap(([kind, topics]) =>
    subethaDeviceGrants([...topics].sort(), { receive: kind === 'notify', readOnly: kind === 'inbox' || kind === 'read', monthlyDollars }));
}
