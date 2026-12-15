/** Explicit, bounded readback of encrypted bytes only. Never requests or accepts an opening key. */
import { boundedBytes, boundedText } from './http.js';
import { SERVICES } from '../services.js';
import { utf8 } from '../core/bytes.js';

export async function readEvidencePublication(intent, signal, transport = (url, options) => fetch(url, options)) {
  signal = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
  const read = async (url, limit) => {
    signal.throwIfAborted();
    const response = await transport(url, { method: 'GET', signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (signal.aborted || response.redirected || response.url && response.url !== url || ![200, 404].includes(response.status)) {
      await response.body?.cancel(); signal.throwIfAborted(); throw new Error('The encrypted file readback was not confirmed.');
    }
    if (response.status === 404) { await response.body?.cancel(); return null; }
    if (limit !== undefined) return boundedBytes(response, signal, limit);
    if (response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') { await response.body?.cancel(); throw new Error('Invalid encrypted-file metadata'); }
    return JSON.parse(await boundedText(response, signal));
  };
  const expected = utf8(intent.body), meta = await read(`${SERVICES.hashbin}/api/content/${intent.cid}`);
  if (meta === null) return { outcome: 'unknown', cid: intent.cid };
  if (!meta || Array.isArray(meta) || meta.hash_256t !== intent.cid || meta.size_bytes !== expected.length) throw new Error('The encrypted-file metadata did not match.');
  const url = `${SERVICES.content}/${intent.cid}`, bytes = await read(url, expected.length);
  if (!bytes || bytes.length !== expected.length || bytes.some((value, index) => value !== expected[index])) throw new Error('The encrypted bytes were not independently confirmed.');
  signal.throwIfAborted();
  return { outcome: 'stored', cid: intent.cid, url };
}
