import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reminderEnvelopeFor } from '../../app/js/providers/reminder-receipt.js';
import { createSubethaAdapter, publicationFor } from '../../app/js/providers/subetha.js';
import { ndjson, providerFixture, signal } from './provider-helpers.js';

const v = JSON.parse(readFileSync(new URL('../../spec/circle-alert-vectors.json', import.meta.url))).vectors[0];
const outgoing = { operationId: '11111111-1111-4111-8111-111111111111', queued: v.event.created, expires: v.event.created + 600, envelope: JSON.stringify(v.envelope) };
const binding = { topic: '@testowner/reminders', actorHandle: 'testowner' };
const publication = await publicationFor(outgoing, binding);
const row = { operationId: outgoing.operationId, at: new Date(outgoing.queued * 1000).toISOString(), input: { subetha_message: JSON.stringify(publication) } };

describe('exact saved reminder storage receipts', () => {
  it('reconstructs the original envelope and verifies storage using account/inbox GETs only', async () => {
    expect(await reminderEnvelopeFor(row, binding)).toEqual(outgoing);
    const f = providerFixture(url => url.endsWith('/v1/whoami') ? Response.json({ handle: 'testowner' }) : ndjson([{ ...publication, event: 'message' }]));
    const result = await createSubethaAdapter(binding, f).reconcile(await reminderEnvelopeFor(row, binding), { signal: signal() });
    expect(result).toEqual({ outcome: 'delivered', receiptId: publication.id });
    expect(f.transport.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET']);
    expect(f.transport.mock.calls.every(([, options]) => options.body === undefined)).toBe(true);
  });

  it('rejects changed identity, times, topic, message, route and executable additions in saved input', async () => {
    for (const change of [{ id: 'other' }, { time: publication.time + 1 }, { expires: publication.expires + 1 },
      { topic: '@other/topic' }, { message: 'changed' }, { route: { mode: 'all', allow: ['sms'] } }, { actions: [] }]) {
      await expect(reminderEnvelopeFor({ ...row, input: { subetha_message: JSON.stringify({ ...publication, ...change }) } }, binding)).rejects.toThrow();
    }
    await expect(reminderEnvelopeFor({ ...row, operationId: crypto.randomUUID() }, binding)).rejects.toThrow();
    await expect(reminderEnvelopeFor({ ...row, at: new Date(Date.parse(row.at) + 1000).toISOString() }, binding)).rejects.toThrow();
    for (const body of ['{', 'null', '[]', 'x'.repeat(2049)]) {
      await expect(reminderEnvelopeFor({ ...row, input: { subetha_message: body } }, binding)).rejects.toThrow();
    }
  });

  it('keeps the saved bytes and route fixed across the publication hash await', async () => {
    const mutable = structuredClone(row), route = { ...binding };
    const pending = reminderEnvelopeFor(mutable, route);
    mutable.input.subetha_message = 'changed'; mutable.operationId = crypto.randomUUID(); route.topic = '@other/topic';
    expect(await pending).toEqual(outgoing);
  });

  it('preserves receiver-owned inbox routing and refuses a topology change', async () => {
    const inboxBinding = { ...binding, topology: 'receiver-inbox' };
    const publication = await publicationFor(outgoing, inboxBinding);
    const saved = { ...row, input: { subetha_message: JSON.stringify(publication) } };
    expect(await reminderEnvelopeFor(saved, inboxBinding)).toEqual(outgoing);
    await expect(reminderEnvelopeFor(saved, binding)).rejects.toThrow('does not match');
  });

  it('keeps missing storage unknown and rejects ciphertext substitutions and duplicate receipts', async () => {
    for (const messages of [[], [{ ...publication, event: 'message', message: 'substituted' }],
      [{ ...publication, event: 'message' }, { ...publication, event: 'message' }]]) {
      const f = providerFixture(url => url.endsWith('/v1/whoami') ? Response.json({ handle: 'testowner' }) : ndjson(messages));
      const pending = createSubethaAdapter(binding, f).reconcile(await reminderEnvelopeFor(row, binding), { signal: signal() });
      if (!messages.length) expect(await pending).toEqual({ outcome: 'unknown' });
      else await expect(pending).rejects.toThrow();
      expect(f.transport.mock.calls.every(([, options]) => options.method === 'GET')).toBe(true);
    }
  });
});
