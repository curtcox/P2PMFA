/** One durable callback intent per route during its ten-minute message lifetime. */
import { alertNow, alertTransaction, requireChannel } from './alert-storage.js';
import { queueOutgoingAlert } from './alert-outbox.js';

export async function queueCallbackAlert(handle, secret, { now = alertNow } = {}) {
  handle = { ...handle };
  const reserved = await alertTransaction(state => {
    const channel = requireChannel(state, handle);
    if (!channel.verified || channel.providerBinding?.purpose !== 'send') throw new Error('Finish the practice check together first.');
    // Old reservations contain no keys or readable message. Bound them to live routes.
    for (const row of state.tables.alertMeta.values()) if (row.id.startsWith('callback:') &&
        (row.expires <= state.time || !state.tables.alertChannels.has(row.channel))) state.remove('alertMeta', row.id);
    const rows = [...state.tables.alertOutbox.values()].filter(row => row.channel === handle.id && !row.cancelled);
    const live = rows.filter(row => row.practice === false && !row.protocol && row.expires > state.time)
      .sort((a, b) => b.queued - a.queued || b.id.localeCompare(a.id))[0];
    if (live) return { row: live };
    if (rows.some(row => ['queued', 'unconfirmed'].includes(row.state))) throw new Error('Check the previous send before asking again.');
    const id = `callback:${handle.id}`, previous = state.tables.alertMeta.get(id);
    if (previous?.generation === handle.generation) return { intent: previous };
    const intent = { id, channel: handle.id, generation: handle.generation, operationId: crypto.randomUUID(), created: state.time, expires: state.time + 600 };
    state.put('alertMeta', intent);
    return { intent };
  }, now);
  if (reserved.row) return reserved.row;
  const intent = reserved.intent;
  return queueOutgoingAlert(handle, secret, { created: intent.created, expires: intent.expires, reason: 'asked-to-wait', practice: false },
    { operationId: intent.operationId, now });
}
