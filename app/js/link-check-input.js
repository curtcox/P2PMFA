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

/** FK2 routes: `#/sign-link?cid=` (cid optional) and `#/verify-link?cid=&token=` (both required). Nothing else. */
export function parseSignedLinkRoute(hash) {
  if (typeof hash !== 'string' || hash.length > 1024) throw new Error('This link is too long to be a P2PMFA link.');
  const route = ['sign-link', 'verify-link'].find(name => hash === `#/${name}` || hash.startsWith(`#/${name}?`));
  if (!route) throw new Error('Invalid signed-link address.');
  const params = new URLSearchParams(hash.slice(route.length + 3)), allowed = route === 'sign-link' ? ['cid'] : ['cid', 'token'];
  if ([...params.keys()].some(key => !allowed.includes(key)) || allowed.some(key => params.getAll(key).length > 1) ||
      params.has('cid') && !validLinkCid(params.get('cid')) || route === 'verify-link' && (!params.get('cid') || !params.get('token'))) {
    throw new Error('This link cannot be used. It may only carry a complete document address and one proof.');
  }
  return { route, cid: params.get('cid') || '', token: params.get('token') || '' };
}
