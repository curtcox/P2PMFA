/** Shared-document challenge profile. See spec/link-check-v1.md; no document is fetched. */
import { concat, utf8 } from './bytes.js';
import { toWords } from './words.js';
import { isCID } from '../../vendor/fragment-kit/src/core/cid.js';

// 256t: six size bytes and a SHA-512 digest, encoded as canonical unpadded base64url. Content of
// 64 bytes or fewer is written inside the address instead, which is 94 characters only at 64 bytes.
export const validLinkCid = cid => isCID(cid) && cid.length === 94;

export async function linkResponseWords(directionKey, challenge, cid) {
  if (!validLinkCid(cid) || !(challenge instanceof Uint8Array) || challenge.length !== 2 || challenge[0] >> 6 !== 3) {
    throw new Error('Use a complete document address and two shared-link challenge words.');
  }
  const message = concat(utf8('p2pmfa-link-check-v1 response'), challenge, utf8(cid));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', directionKey, message));
  return toWords(mac.slice(0, 3));
}
