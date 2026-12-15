/** Bounded, consent-guarded provider HTTP. No credentials or responses are persisted here. */
import { SERVICES } from '../services.js';
import { sharing } from '../sharing.js';

export const PROVIDER_FEATURE = 'circle-alerts';
const ORIGINS = Object.freeze({ subetha: SERVICES.subetha, cronly: SERVICES.cronly });

export async function boundedBytes(response, signal, limit = 16384) {
  if (response.headers.get('content-length') && Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel(); throw new Error('Provider reply is too large');
  }
  if (!response.body) throw new Error('Provider reply is missing');
  const reader = response.body.getReader();
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  const parts = []; let size = 0;
  try {
    signal.throwIfAborted();
    while (true) {
      const { value, done } = await reader.read(); signal.throwIfAborted();
      if (done) break;
      size += value.length;
      if (size > limit) { await reader.cancel(); throw new Error('Provider reply is too large'); }
      parts.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return bytes;
  } finally { signal.removeEventListener('abort', abort); reader.releaseLock(); }
}

export async function boundedText(response, signal, limit = 16384) {
  return new TextDecoder('utf-8', { fatal: true }).decode(await boundedBytes(response, signal, limit));
}

export function createProviderHttp(provider, { authorize, signedTransport, feature = PROVIDER_FEATURE, controls = sharing, transport = (url, options) => fetch(url, options) }) {
  const origin = ORIGINS[provider];
  if (!origin || (typeof authorize === 'function') === (typeof signedTransport === 'function')) throw new Error('Unsupported provider configuration');
  return async function request(path, { method = 'GET', body, idempotencyKey, signal, ndjson = false, allowNotFound = false, accepted = [200] } = {}) {
    const url = new URL(path, origin);
    if (url.origin !== origin || url.username || url.password || url.hash || !path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid provider destination');
    if (!signal || signal.aborted) throw new DOMException('Provider action was stopped', 'AbortError');
    // Pin the wire bytes and accepted statuses before consent journaling or authorization
    // can yield. Callers may still hold and edit the original request objects.
    const serializedBody = body === undefined ? undefined : JSON.stringify(body);
    accepted = [...accepted];
    return controls.run(feature, async ({ signal: consentSignal }) => {
      const combined = AbortSignal.any([signal, consentSignal, AbortSignal.timeout(10000)]);
      combined.throwIfAborted();
      const authorization = signedTransport ? null : await authorize({ provider, method, url: url.href, signal: combined });
      combined.throwIfAborted();
      if (!signedTransport && (typeof authorization !== 'string' || !authorization || authorization.length > 16384 || /[\r\n]/.test(authorization))) throw new Error('Provider authorization is unavailable');
      const response = await (signedTransport || transport)(url.href, {
        method, headers: { ...(authorization ? { Authorization: authorization } : {}), Accept: ndjson ? 'application/x-ndjson' : 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
        ...(serializedBody === undefined ? {} : { body: serializedBody }),
        signal: combined, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      });
      combined.throwIfAborted();
      if (response.redirected || response.url && response.url !== url.href) { await response.body?.cancel(); throw new Error('Unexpected provider destination'); }
      if (response.status === 404 && allowNotFound) { await response.body?.cancel(); return null; }
      if (!accepted.includes(response.status)) { await response.body?.cancel(); throw new Error('Provider request was not confirmed'); }
      const contentType = response.headers.get('content-type')?.split(';')[0].trim();
      if (!['application/json', ...(ndjson ? ['application/x-ndjson'] : [])].includes(contentType)) { await response.body?.cancel(); throw new Error('Invalid provider reply'); }
      const text = await boundedText(response, combined, ndjson ? 262144 : 16384);
      combined.throwIfAborted();
      try {
        const record = value => {
          if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
          return value;
        };
        return ndjson ? text.trim().split('\n').filter(Boolean).map(line => record(JSON.parse(line))) : record(JSON.parse(text));
      }
      catch { throw new Error('Invalid provider reply'); }
    });
  };
}
