/** Dispatch only after selecting the expected pair context and its pinned signature key. */
import { receiveCircleAlert } from './core/circle-alert.js';
import { receivePresence } from './core/presence.js';
import { fromHex } from './core/bytes.js';

export function receivePairedMessage(secret, channel, pair, envelope, options) {
  const context = { pairId: fromHex(channel.pairId), epoch: channel.epoch, direction: channel.direction };
  if (JSON.parse(envelope)?.type === 'p2pmfa-presence') {
    if (!pair?.presence?.binding || pair.presence.epoch !== channel.epoch) throw new Error('Confirm signing keys with this person first.');
    return receivePresence(secret, pair.presence.peerKey, context, envelope, options);
  }
  return receiveCircleAlert(secret, context, envelope, options);
}
