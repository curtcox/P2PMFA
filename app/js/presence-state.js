/** Synchronous signed-check state transitions shared by foreground and worker transactions. */
export const presenceId = (channel, id) => `${channel.pairId}:${channel.epoch}:${id}`;
export const opposite = direction => direction === 'a2b' ? 'b2a' : 'a2b';

export function requirePresencePair(state, channel) {
  const pair = state.tables.pairs.get(channel.pairId);
  if (!pair?.presence?.binding || pair.presence.epoch !== channel.epoch || !pair.presence.peerKey || !pair.presence.privateKey) throw new Error('Confirm signing keys with this person first.');
  return pair;
}

export function makeRoomForPresence(state) {
  const old = [...state.tables.presence.values()].filter(row => row.expires <= state.time).sort((a, b) => a.expires - b.expires);
  while (state.tables.presence.size >= 100 && old.length) state.remove('presence', old.shift().id);
  if (state.tables.presence.size >= 100) throw new Error('The signed-check list is full. Wait for older checks to expire.');
}

/** Not-me dominates yes. A reply cannot satisfy a different request or outlive its question. */
export function applyPresenceIncoming(state, channel, event) {
  const pair = requirePresencePair(state, channel);
  if (event.phase === 'question') {
    const id = presenceId(channel, event.id);
    if (state.tables.presence.has(id)) throw new Error('Signed check already received or refused');
    makeRoomForPresence(state);
    state.put('presence', { id, pairId: channel.pairId, epoch: channel.epoch, keyBinding: pair.presence.binding,
      channel: channel.id, direction: channel.direction, side: 'incoming', state: 'waiting', eventId: event.id,
      kind: event.kind, practice: event.practice, created: event.created, expires: event.expires, digest: event.digest });
    return;
  }
  const id = presenceId(channel, event.requestId), request = state.tables.presence.get(id);
  if (!request || request.side !== 'outgoing' || request.keyBinding !== pair.presence.binding ||
      request.direction !== opposite(channel.direction) || request.expires <= state.time ||
      event.expires > request.expires || event.created < request.created - 30 ||
      event.kind !== request.kind || event.practice !== request.practice || event.requestDigest !== request.digest ||
      !['pending', 'yes', 'not-me'].includes(request.state) || request.state === 'not-me' && event.decision !== 'not-me') {
    throw new Error('Signed answer does not match a current question');
  }
  state.put('presence', { ...request, state: event.decision, answered: state.time, answerId: event.id });
}
