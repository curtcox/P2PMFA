/** SubEtha S2 publishing/readback adapter. Service acceptance is never a human receipt. */
import { fromBase64Url, toBase64Url, utf8 } from '../core/bytes.js';
import { createProviderHttp } from './http.js';

export function subethaBinding({ topic, actorHandle, topology }) {
  if (typeof topic !== 'string' || !/^@[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/[A-Za-z0-9_-]{1,64}$/.test(topic) ||
      typeof actorHandle !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/.test(actorHandle)) throw new Error('Invalid SubEtha account or topic');
  if (topology !== undefined && topology !== 'receiver-inbox') throw new Error('Invalid alert topic ownership');
  return Object.freeze({ provider: 'subetha', topic, actorHandle, ...(topology ? { topology } : {}) });
}

/** Ordinary ULID encoding: queued milliseconds and 80 hash bits from the random operation id. */
export async function publicationFor(row, binding) {
  row = { ...row }; // Keep validation, hashing and publication on one snapshot across awaits.
  if (!row || typeof row.operationId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(row.operationId) ||
      !Number.isSafeInteger(row.queued) || row.queued < 0 || row.queued * 1000 >= 2 ** 48 ||
      !Number.isSafeInteger(row.expires) || row.expires <= row.queued || row.expires > row.queued + 600 ||
      typeof row.envelope !== 'string' || row.envelope.length > 1024) throw new Error('Invalid outgoing alert');
  const envelope = JSON.parse(row.envelope);
  if (!envelope || Object.keys(envelope).sort().join(',') !== 'ciphertext,iv,salt,type,version' || !['p2pmfa-circle-alert', 'p2pmfa-presence'].includes(envelope.type) || envelope.version !== 1) throw new Error('Invalid encrypted alert');
  for (const [field, size] of [['salt', 32], ['iv', 12], ['ciphertext', envelope.type === 'p2pmfa-presence' ? 592 : 272]]) {
    if (typeof envelope[field] !== 'string') throw new Error('Invalid encrypted alert');
    const bytes = fromBase64Url(envelope[field]);
    if (bytes.length !== size || toBase64Url(bytes) !== envelope[field]) throw new Error('Invalid encrypted alert');
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(row.operationId)));
  let n = BigInt(row.queued * 1000);
  for (const byte of hash.slice(0, 10)) n = n * 256n + BigInt(byte);
  let id = ''; const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  for (let i = 0; i < 26; i++) { id = alphabet[Number(n % 32n)] + id; n /= 32n; }
  return { id, topic: binding.topic, time: row.queued, expires: row.expires, message: row.envelope,
    route: binding.topology === 'receiver-inbox' ? { mode: 'all', allow: ['poll', 'webpush'] } : { mode: 'any', allow: ['ws', 'sse', 'poll'] } };
}

export function verifyPublication(value, expected) {
  if (!value || Array.isArray(value) || Object.keys(value).sort().join(',') !== 'event,expires,id,message,route,time,topic' ||
      value.event !== 'message' || ['id', 'topic', 'time', 'expires', 'message'].some(key => value[key] !== expected[key]) ||
      !value.route || Object.keys(value.route).sort().join(',') !== 'allow,mode' || value.route.mode !== expected.route.mode ||
      JSON.stringify(value.route.allow) !== JSON.stringify(expected.route.allow)) throw new Error('SubEtha receipt does not match this alert');
  return { outcome: 'delivered', receiptId: value.id };
}

export function createSubethaAdapter(config, options) {
  const binding = subethaBinding(config), request = createProviderHttp('subetha', options);
  const account = async signal => {
    if ((await request('/v1/whoami', { signal }))?.handle !== binding.actorHandle) throw new Error('The SubEtha account changed');
  };
  const inbox = async signal => {
    const messages = await request(`/${binding.topic}/json?poll=1`, { signal, ndjson: true });
    if (messages.length > 200) throw new Error('Too many SubEtha messages to inspect');
    if (messages.some(item => item?.event === 'message' && item.topic !== binding.topic)) throw new Error('SubEtha message does not match this topic');
    return messages;
  };
  return Object.freeze({
    binding,
    async publish(row, { signal }) {
      row = { ...row }; // The idempotency key must stay bound to these exact encrypted bytes.
      if (binding.topology !== 'receiver-inbox' && binding.topic.split('/')[0] !== `@${binding.actorHandle}`) throw new Error('Only the topic owner may publish circle alerts');
      const expected = await publicationFor(row, binding);
      await account(signal);
      const value = await request('/', { method: 'POST', body: expected, idempotencyKey: row.operationId, signal });
      verifyPublication(value, expected);
      // Read back independently; a matching POST echo alone is not our persisted receipt.
      const messages = await inbox(signal);
      const found = messages.filter(item => item?.id === expected.id);
      if (found.length !== 1) throw new Error('SubEtha storage receipt is not confirmed');
      return verifyPublication(found[0], expected);
    },
    async reconcile(row, { signal }) {
      const expected = await publicationFor(row, binding);
      await account(signal);
      const messages = await inbox(signal);
      const found = messages.filter(item => item?.id === expected.id);
      // Absence from a retained inbox cannot prove an outstanding request did not arrive.
      if (!found.length) return { outcome: 'unknown' };
      if (found.length !== 1) throw new Error('Conflicting SubEtha receipts');
      return verifyPublication(found[0], expected);
    },
    async poll({ signal }) {
      await account(signal);
      const messages = await inbox(signal);
      const items = [];
      for (const item of messages) {
        if (!item || typeof item !== 'object' || Array.isArray(item) || item.event !== 'message') continue;
        if (typeof item.message === 'string' && item.message.length <= 1024) {
          items.push(Object.freeze({ id: typeof item.id === 'string' ? item.id : null, envelope: item.message }));
        }
      }
      return items;
    },
  });
}
