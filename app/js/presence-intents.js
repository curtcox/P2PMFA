/** Durable UI intents for signed checks. Cryptography and outbox claims stay in their existing modules. */
import { PRESENCE_KINDS } from './core/presence.js';
import { alertNow, alertTransaction, requireChannel } from './alert-storage.js';
import { opposite } from './core/protocol.js';
import { requirePresencePair } from './presence-state.js';
import { queuePresence } from './presence-mailbox.js';

export async function queuePresenceIntent(handle, { kind, practice = false, requestId = null, decision = null, signal, now = alertNow }) {
  handle = { ...handle };
  const reserved = await alertTransaction(state => {
    signal.throwIfAborted();
    const channel = requireChannel(state, handle), pair = requirePresencePair(state, channel);
    if (!channel.verified || channel.providerBinding?.purpose !== 'send') throw new Error('Verify this sending route first.');
    let request = null;
    if (requestId !== null) {
      request = state.tables.presence.get(requestId);
      if (!request || request.side !== 'incoming' || request.keyBinding !== pair.presence.binding || request.expires <= state.time ||
          request.direction !== opposite(channel.direction) || !['yes', 'not-me'].includes(decision) ||
          !['waiting', 'yes', 'not-me'].includes(request.state) || request.state === 'not-me' && decision !== 'not-me') throw new Error('This question is no longer waiting for that answer.');
      kind = request.kind; practice = request.practice;
    } else if (!PRESENCE_KINDS.includes(kind) || typeof practice !== 'boolean' || decision !== null) throw new Error('Choose a signed question kind.');
    const rows = [...state.tables.alertOutbox.values()].filter(row => row.channel === handle.id && !row.cancelled);
    const matching = rows.filter(row => row.protocol === 'presence' && row.keyBinding === pair.presence.binding && (request
      ? row.questionId === request.id && row.decision === decision
      : row.decision === null && state.tables.presence.get(row.questionId)?.state === 'pending' &&
        state.tables.presence.get(row.questionId)?.kind === kind && row.practice === practice && row.expires > state.time));
    if (matching.length > 1) throw new Error('More than one saved message matches. Check the saved receipts and use another way.');
    if (matching.length === 1) return { row: matching[0] };
    // A negative correction must not be blocked by an earlier uncertain Yes. It
    // gets its own intent; an uncertain negative is still never dispatched twice.
    if (decision !== 'not-me' && rows.some(row => ['queued', 'unconfirmed'].includes(row.state))) throw new Error('Check the previous send first.');
    for (const row of state.tables.alertMeta.values()) if (row.id.startsWith('presence-intent:') &&
        (row.expires <= state.time || !state.tables.alertChannels.has(row.channel))) state.remove('alertMeta', row.id);
    const id = `presence-intent:${JSON.stringify([handle.id, kind, practice, requestId, decision])}`;
    let intent = state.tables.alertMeta.get(id);
    if (intent) {
      const prior = state.tables.alertOutbox.get(`${handle.id}:${intent.operationId}`);
      // A new explicit question after an answer needs a fresh event and cannot
      // inherit the earlier Yes. Only a pending question is shared across tabs.
      if (prior || intent.keyBinding !== pair.presence.binding || intent.generation !== handle.generation) intent = null;
    }
    if (!intent) {
      intent = { id, channel: handle.id, generation: handle.generation, keyBinding: pair.presence.binding,
        operationId: crypto.randomUUID(), expires: request?.expires ?? state.time + 120 };
      state.put('alertMeta', intent);
    }
    return { intent, kind, practice };
  }, now);
  if (reserved.row) return reserved.row;
  return queuePresence(handle, { kind: reserved.kind, practice: reserved.practice, requestId, decision, signal, now, operationId: reserved.intent.operationId });
}

export const listPresenceMessages = pairId => alertTransaction(state => [...state.tables.alertOutbox.values()].filter(row =>
  row.protocol === 'presence' && row.keyBinding === state.tables.pairs.get(pairId)?.presence?.binding &&
  state.tables.alertChannels.get(row.channel)?.pairId === pairId).map(row => ({ id: row.id, channel: row.channel,
  questionId: row.questionId, decision: row.decision, state: row.state, receiptId: row.receiptId, cancelled: row.cancelled })));
