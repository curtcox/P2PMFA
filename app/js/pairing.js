/**
 * One pairing between two people (spec §3). A starts and shows M1; B scans it and shows M2; A
 * scans that and shows M3; B scans it. Both compare three words aloud, then savePairing() keeps
 * the pair. Until then nothing is stored. Screens are in screens/pair.js.
 */
import { toHex } from './core/bytes.js';
import * as P from './core/protocol.js';
import { encode } from './messages.js';
import { getMyName } from './profile.js';
import { addHistory, getPair, putPair } from './store.js';

/**
 * Keys for one pairing, or null when this browser has no X25519. Only NotSupportedError means
 * that: a browser that has it can still fail to make a key once, so any other error is tried again.
 */
export async function pairingKeys(create = P.newPairingKeys) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await create();
    } catch (error) {
      if (error?.name === 'NotSupportedError') return null;
      if (attempt === 5) throw new Error('This device could not make a pairing key. Nothing was saved. Please try again.', { cause: error });
    }
  }
}

/**
 * Begins as 'a' (starts) or 'b' (joins), or returns null when this browser cannot pair. Set
 * `remote` when any step used text instead of a scan: the pair is then marked lower trust.
 */
export async function beginPairing(role) {
  const keys = await pairingKeys();
  return keys && { role, keys, myName: await getMyName(), peer: null, remote: false };
}

export const firstCode = async ({ keys, myName }) => encode({ t: 'm1', commit: await P.commitment(keys.pub, keys.nonce), name: myName });
export const secondCode = ({ keys, myName }) => encode({ t: 'm2', pub: keys.pub, nonce: keys.nonce, name: myName });
export const thirdCode = ({ keys }) => encode({ t: 'm3', pub: keys.pub, nonce: keys.nonce });

/** Keeps the other person's M1 or M2, already decoded. */
export function heardFrom(pairing, { t, commit, pub, nonce, name }) {
  pairing.peer = t === 'm1' ? { commit, name } : { pub, nonce, name };
}

/** B only: takes M3. Returns false when it does not belong to the M1 that B scanned first. */
export async function heardThird(pairing, { pub, nonce }) {
  if (!await P.checkCommitment(pairing.peer.commit, pub, nonce)) return false;
  Object.assign(pairing.peer, { pub, nonce });
  return true;
}

/** The words to compare aloud, and a name to suggest. Throws when their code cannot be used. */
export async function comparePairing({ role, keys, peer }) {
  const [a, b] = role === 'a' ? [keys, peer] : [peer, keys];
  const result = await P.finishPairing({ role, privateKey: keys.privateKey, pubA: a.pub, nonceA: a.nonce, pubB: b.pub, nonceB: b.nonce });
  const id = toHex(result.pairId);
  return { id, secret: result.secret, words: result.confirm, name: (await getPair(id))?.name || peer.name || '' };
}

/** Saves the pair once both people say the words match. */
export async function savePairing({ role, remote }, { id, secret }, name) {
  await putPair({ id, name: name.trim() || 'Them', role, trust: remote ? 'remote' : 'in-person', created: Date.now(), epoch: 0, secret, previous: null });
  await addHistory({ pairId: id, kind: 'pairing', result: 'verified', drill: false });
}
