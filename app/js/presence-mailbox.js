/** Signed-check intents use the same crash-safe encrypted outbox as callback alerts. */
import { fromHex } from './core/bytes.js';
import { incoming, opposite, outgoing } from './core/protocol.js';
import { newPresenceKey, exportPresenceKey, makePresenceOffer, readPresenceOffer, presenceConfirmation,
  newPresenceQuestion, presenceDigest, sealPresence } from './core/presence.js';
import { alertNow, alertTransaction, channelContext, requireChannel, ALERT_OUTBOX_LIMIT } from './alert-storage.js';
import { commitPresenceBinding } from './store.js';
import { presenceId, makeRoomForPresence, requirePresencePair } from './presence-state.js';

export async function beginPresenceSetup(pairId) {
  const keys = await newPresenceKey(), publicRaw = await exportPresenceKey(keys.publicKey);
  const pair = await alertTransaction(state => {
    const pair = state.tables.pairs.get(pairId);
    if (!pair?.secret || !['a', 'b'].includes(pair.role)) throw new Error('Pair with this person first.');
    if (pair.pendingPresence) return pair;
    const updated = { ...pair, pendingPresence: { ...keys, publicRaw } };
    state.put('pairs', updated); return updated;
  });
  const context = { pairId: fromHex(pairId), epoch: pair.epoch ?? 0, direction: outgoing(pair) };
  return { offer: await makePresenceOffer(pair.secret, context, pair.pendingPresence.publicKey) };
}

export async function inspectPresenceOffer(pairId, offer) {
  const pair = await alertTransaction(state => state.tables.pairs.get(pairId));
  if (!pair?.pendingPresence) throw new Error('Start signing setup again.');
  const epoch = pair.epoch ?? 0, ownRaw = pair.pendingPresence.publicRaw;
  const context = { pairId: fromHex(pairId), epoch, direction: incoming(pair) };
  const peer = await readPresenceOffer(pair.secret, context, offer.trim());
  const words = await presenceConfirmation(context, ...(pair.role === 'a' ? [ownRaw, peer.raw] : [peer.raw, ownRaw]));
  return { epoch, ownRaw, peerRaw: peer.raw, peerKey: peer.key, words };
}
export const confirmPresenceSetup = commitPresenceBinding;

export const listPresence = pairId => alertTransaction(state => [...state.tables.presence.values()]
  .filter(row => row.pairId === pairId && row.keyBinding === state.tables.pairs.get(pairId)?.presence?.binding)
  .sort((a, b) => b.created - a.created || a.id.localeCompare(b.id)));

/** Create once, persist before dispatch; unknown sends are reconciled without another POST. */
export async function queuePresence(handle, { kind, practice = false, requestId = null, decision = null, operationId, now = alertNow, signal }) {
  handle = { ...handle };
  if (typeof operationId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(operationId)) throw new Error('A stable random operation id is required');
  const id = `${handle.id}:${operationId}`, fingerprint = JSON.stringify(['presence', kind, practice, requestId, decision]);
  const check = state => {
    signal?.throwIfAborted();
    const channel = requireChannel(state, handle), pair = requirePresencePair(state, channel);
    if (channel.providerBinding && (!channel.verified || channel.providerBinding.purpose !== 'send')) throw new Error('Verify this sending route first.');
    const previous = state.tables.alertOutbox.get(id);
    if (previous && previous.fingerprint !== fingerprint) throw new Error('This outgoing operation already has different contents');
    const request = requestId ? state.tables.presence.get(requestId) : null;
    if (requestId && (!request || request.side !== 'incoming' || request.keyBinding !== pair.presence.binding || request.direction !== opposite(channel.direction) ||
        request.expires <= state.time || !['waiting', 'yes', 'not-me'].includes(request.state) || request.state === 'not-me' && decision !== 'not-me' ||
        request.state === 'yes' && decision === 'yes' && !previous)) throw new Error('This question is no longer waiting for that answer.');
    return { channel, pair, previous, request, time: state.time };
  };
  const before = await alertTransaction(check, now);
  if (before.previous) return before.previous;
  const { pair, channel, request, time } = before;
  const event = request ? { phase: 'answer', id: newPresenceQuestion({ kind: request.kind, created: time }).id,
    created: time, expires: request.expires, kind: request.kind, practice: request.practice,
    decision, requestId: request.eventId, requestDigest: request.digest }
    : newPresenceQuestion({ kind, practice, created: time });
  const context = channelContext(channel), digest = await presenceDigest(context, event);
  const envelope = await sealPresence(pair.secret, pair.presence.privateKey, context, event);
  return alertTransaction(state => {
    const current = check(state);
    if (current.previous) return current.previous;
    if (current.pair.presence.binding !== pair.presence.binding || event.expires <= state.time) throw new Error('The signed check changed or expired.');
    for (const old of state.tables.alertOutbox.values()) if (old.expires <= state.time && ['delivered', 'cancelled', 'expired'].includes(old.state)) state.remove('alertOutbox', old.id);
    if (state.tables.alertOutbox.size >= ALERT_OUTBOX_LIMIT) throw new Error('The alert outbox is full. Resolve uncertain sends first.');
    const questionId = request?.id || presenceId(channel, event.id);
    if (request) {
      state.put('presence', { ...current.request, state: decision, answered: state.time });
      if (decision === 'not-me') for (const old of state.tables.alertOutbox.values()) {
        if (old.protocol === 'presence' && old.questionId === questionId && old.decision === 'yes' && old.state === 'queued') {
          state.put('alertOutbox', { ...old, state: 'cancelled', cancelled: true });
        }
      }
    }
    else {
      makeRoomForPresence(state);
      state.put('presence', { id: questionId, eventId: event.id, pairId: channel.pairId, epoch: channel.epoch,
        keyBinding: pair.presence.binding, channel: channel.id, direction: channel.direction, side: 'outgoing',
        state: 'pending', kind, practice, created: event.created, expires: event.expires, digest });
    }
    const row = { id, channel: channel.id, operationId, fingerprint, envelope, expires: event.expires, queued: state.time,
      state: 'queued', attempt: null, cancelled: false, receiptId: null, practice: event.practice,
      protocol: 'presence', questionId, decision, keyBinding: pair.presence.binding };
    state.put('alertOutbox', row); return row;
  }, now);
}
