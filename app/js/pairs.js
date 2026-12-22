/**
 * The people paired on this device: reading, editing and vouching. New pairs come from
 * pairing.js and checks are in checks.js.
 */
import { addHistory, deletePair, getPair, listPairs, updatePair } from './store.js';

export { deletePair, getPair, listPairs };

export const inPersonPairs = (pairs) => pairs.filter((pair) => pair.trust === 'in-person');

export const editPair = (id, { name, relation }) => updatePair(id, (saved) => ({ ...saved, name: name.trim() || saved.name, relation }));

/** Raises a remote pair's trust after verifyVouchToken() accepted `voucherPair`'s code. */
export async function acceptVouch(id, { voucherPair, issuedAt }) {
  await updatePair(id, (saved) => ({
    ...saved,
    trust: 'remote-vouched',
    vouchedBy: { pairId: voucherPair.id, name: voucherPair.name, at: issuedAt * 1000, acceptedAt: Date.now() },
  }));
  await addHistory({ pairId: id, kind: 'vouch', result: 'verified', drill: false });
}
