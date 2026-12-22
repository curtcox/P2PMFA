/** FK2: signed-link proofs for people with signed checks set up. See spec/link-v1.md. */
import { fromHex } from './core/bytes.js';
import { decodeLinkToken, linkStatus, openLink, sealLink } from './core/link-sign.js';
import { incoming, outgoing } from './core/protocol.js';
import { listPairs } from './store.js';

const seconds = () => Math.floor(Date.now() / 1000);
const context = (pair, direction) => ({ pairId: fromHex(pair.id), epoch: pair.presence.epoch, direction });

/** Pairs that can make and check proofs. */
export const proofPairs = async () => (await listPairs()).filter((pair) => Boolean(pair.presence?.binding && pair.presence.privateKey && pair.presence.peerKey));

export const makeProof = (pair, cid) => sealLink(pair.secret, pair.presence.privateKey, context(pair, outgoing(pair)), { cid, issued: seconds() });

/**
 * Who made a proof, if it was for this device and this document. `status` is ok, wrong-document,
 * not-yet, expired, damaged, changed, mine (made here) or unknown. `pair` is set for ok and mine.
 */
export async function checkProof(pairs, token, cid, now = seconds()) {
  let parts;
  try { parts = decodeLinkToken(token); } catch { return { status: 'damaged' }; }
  for (const pair of pairs) {
    let proof;
    try { proof = await openLink(pair.secret, pair.presence.peerKey, context(pair, incoming(pair)), parts); }
    catch { return { status: 'changed' }; }
    if (proof) return { status: linkStatus(proof, cid, now), pair, proof };
  }
  // Opening under a pair's outgoing direction means this device made it (its signature is ours, not the peer's).
  for (const pair of pairs) {
    let mine;
    try { mine = await openLink(pair.secret, pair.presence.peerKey, context(pair, outgoing(pair)), parts) !== null; } catch { mine = true; }
    if (mine) return { status: 'mine', pair };
  }
  return { status: 'unknown' };
}
