import { expect, it } from 'vitest';
import vectors from '../../../spec/link-check-vectors.json';
import { fromHex } from './bytes.js';
import { directionKey, importSecret, responseWords } from './protocol.js';
import { linkResponseWords, validLinkCid } from './link-check.js';
import { parseLinkCheck } from '../link-check-input.js';

it('matches independent Python vectors and separates CID, challenge, direction and ordinary checks', async () => {
  const secret = await importSecret(fromHex(vectors.secret)), results = [];
  for (const row of vectors.vectors) {
    const key = await directionKey(secret, row.direction), challenge = fromHex(row.challenge);
    const words = await linkResponseWords(key, challenge, row.cid);
    expect(words).toEqual(row.response);
    expect(words).not.toEqual(await responseWords(key, challenge));
    results.push(words.join(' '));
  }
  expect(new Set(results).size).toBe(vectors.vectors.length);
});

it('rejects noncanonical CIDs, malformed challenges and inbound identity/answer injection', async () => {
  const cid = vectors.vectors[0].cid, key = await directionKey(await importSecret(fromHex(vectors.secret)), 'a2b');
  expect(parseLinkCheck('#/check')).toBe('');
  expect(parseLinkCheck(`#/check?cid=${cid}`)).toBe(cid);
  for (const bad of ['', cid + '=', cid + '\n', cid.slice(1), cid.slice(0, -1) + 'B', 'https://256t.us/' + cid, 'A'.repeat(94), 'AAAAAAA_' + cid.slice(8), 'x'.repeat(10000), '<img src=x>']) {
    expect(validLinkCid(bad)).toBe(false);
    await expect(linkResponseWords(key, fromHex('c001'), bad)).rejects.toThrow();
  }
  for (const challenge of [fromHex('0001'), fromHex('c0'), fromHex('c00101'), [192, 1]]) {
    await expect(linkResponseWords(key, challenge, cid)).rejects.toThrow();
  }
  for (const hash of [`#/check?cid=${cid}&cid=${cid}`, '#/check?cid=', '#/check?cid=%FF',
    `#/check?cid=${cid}?pair=Bob`, '#/check\n', `#/check?cid=${cid}&pair=Bob`, `#/check?cid=${cid}&challenge=apple`, '#/check?return=https://elsewhere', '#/check?' + 'x'.repeat(513)]) {
    expect(() => parseLinkCheck(hash)).toThrow();
  }
});

it('parses FK2 sign and verify routes strictly', async () => {
  const { parseSignedLinkRoute } = await import('../link-check-input.js');
  const cid = vectors.vectors[0].cid, token = 'P2PMFA-LINK1.' + 'A'.repeat(336);
  expect(parseSignedLinkRoute('#/sign-link')).toEqual({ route: 'sign-link', cid: '', token: '' });
  expect(parseSignedLinkRoute(`#/sign-link?cid=${cid}`).cid).toBe(cid);
  expect(parseSignedLinkRoute(`#/verify-link?cid=${cid}&token=${token}`)).toEqual({ route: 'verify-link', cid, token });
  for (const bad of ['#/sign-linkx', `#/sign-link?cid=${cid}&token=${token}`, `#/sign-link?cid=${cid}&cid=${cid}`, '#/sign-link?cid=bad', '#/verify-link',
    `#/verify-link?cid=${cid}`, `#/verify-link?token=${token}`, `#/verify-link?cid=${cid}&token=${token}&name=x`, `#/verify-link?cid=${cid}&token=${'x'.repeat(1100)}`]) {
    expect(() => parseSignedLinkRoute(bad), bad).toThrow();
  }
});
