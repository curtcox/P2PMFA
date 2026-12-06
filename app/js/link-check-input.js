/** Strict inbound fragment parsing. A link cannot select a person or supply a challenge. */
import { validLinkCid } from './core/link-check.js';

export function parseLinkCheck(hash) {
  if (typeof hash !== 'string' || hash.length > 512 || !(hash === '#/check' || hash.startsWith('#/check?'))) throw new Error('Invalid document-check address.');
  const params = new URLSearchParams(hash.slice(8));
  if ([...params.keys()].some(key => key !== 'cid') || params.getAll('cid').length > 1 || params.has('cid') && !validLinkCid(params.get('cid'))) {
    throw new Error('Use a complete document address. This link cannot choose a person or ask you for words.');
  }
  return params.get('cid') || '';
}
