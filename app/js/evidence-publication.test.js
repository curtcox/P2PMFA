import { expect, it, vi } from 'vitest';
import { sealEvidence } from './evidence.js';
import { evidenceCid, newEvidencePublication, requireEvidenceIntent } from './evidence-publication.js';
import { newPracticeIntent } from './providers/hashbin-practice.js';
import { createHashbinOperation, operationDescriptor, operationApproval, verifiesOperationApproval } from './providers/hashbin-operation.js';
import { evidenceRecoveryGrants, verifiesEvidenceRecovery } from './providers/evidence-permissions.js';

const gate = 'gate_0123456789ABCDEF', signal = () => new AbortController().signal;
async function fixture() {
  const files = await sealEvidence('Private timeline: I called the bank.');
  const intent = { ...await newEvidencePublication(files.bundle, files.keyFile, gate, 'initial'), accountId: 'original-account' };
  const operation = { ...operationDescriptor(intent), state: 'stored', receipt: { cid: intent.cid, size_bytes: Buffer.byteLength(intent.body), cost_cents: 1, expires_at: '2030-01-01T00:00:00.000Z' } };
  let stored = null;
  const request = vi.fn(async (_url, options) => {
    if (options.method === 'POST') stored = operation;
    return Response.json({ account_id: intent.accountId, operation: stored }, { status: options.method === 'POST' ? 201 : 200 });
  });
  const publicTransport = vi.fn(async url => url.startsWith('https://hashbin.org/')
    ? Response.json({ hash_256t: intent.cid, size_bytes: Buffer.byteLength(intent.body) }) : new Response(intent.body));
  const controls = { run: (feature, work) => { expect(feature).toBe('evidence-publish'); return work({ signal: signal() }); } };
  return { files, intent, operation, request, publicTransport, controls };
}

it('authenticates locally and returns only ciphertext, with independent SHA-512 content addressing', async () => {
  const { files, intent } = await fixture();
  expect(JSON.stringify(intent)).not.toContain(JSON.parse(files.keyFile).key);
  expect(JSON.stringify(intent)).not.toContain('Private timeline');
  expect(intent.body).toBe(files.bundle);
  const digest = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(files.bundle));
  const size = Buffer.alloc(6); size.writeUIntBE(Buffer.byteLength(files.bundle), 0, 6);
  expect(intent.cid).toBe(size.toString('base64url') + Buffer.from(digest).toString('base64url'));
  await expect(requireEvidenceIntent(intent)).resolves.toBeUndefined();
  const other = await sealEvidence('Other notes');
  await expect(newEvidencePublication(files.bundle, other.keyFile, gate, 'initial')).rejects.toThrow();
  for (const body of [files.keyFile, 'plain notes', JSON.stringify({ ...JSON.parse(files.bundle), key: 'must not be uploaded' })]) {
    await expect(newEvidencePublication(body, files.keyFile, gate, 'initial')).rejects.toThrow();
  }
  const large = await sealEvidence('x'.repeat(16000));
  await expect(evidenceCid(large.bundle)).rejects.toThrow('too long');
});

it('keeps practice and encrypted-file consent and validators separate before any request', async () => {
  const f = await fixture();
  await expect(createHashbinOperation(f).publish(f.intent, { signal: signal() })).rejects.toThrow();
  const practice = { ...await newPracticeIntent(gate, 'initial'), operationVersion: 1, accountId: f.intent.accountId };
  await expect(createHashbinOperation({ ...f, purpose: 'evidence' }).publish(practice, { signal: signal() })).rejects.toThrow();
  expect(f.request).not.toHaveBeenCalled();
});

it('sends the exact encrypted file and independently verifies bytes and original charge', async () => {
  const f = await fixture(), adapter = createHashbinOperation({ ...f, purpose: 'evidence' });
  const result = await adapter.publish(f.intent, { signal: signal() });
  expect(result).toMatchObject({ outcome: 'stored', cid: f.intent.cid, costCents: 1 });
  expect(f.request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'POST', 'GET']);
  expect(f.request.mock.calls[1][1].body).toBe(f.files.bundle);
  expect(JSON.stringify(f.request.mock.calls)).not.toContain(JSON.parse(f.files.keyFile).key);
  expect(f.publicTransport.mock.calls.every(([, options]) => options.method === 'GET' && options.credentials === 'omit')).toBe(true);
  await expect(adapter.reconcile(f.intent, { signal: signal() })).resolves.toMatchObject({ outcome: 'stored', costCents: 1 });
  expect(f.request.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
});

it('recovers a lost success with reads only and rejects substituted bytes, accounts and late stop', async () => {
  const f = await fixture(), request = async (url, options) => {
    const response = await f.request(url, options);
    if (options.method === 'POST') throw new Error('lost success');
    return response;
  };
  const adapter = createHashbinOperation({ ...f, request, purpose: 'evidence' });
  await expect(adapter.publish(f.intent, { signal: signal() })).rejects.toThrow('lost success');
  await expect(adapter.reconcile(f.intent, { signal: signal() })).resolves.toMatchObject({ outcome: 'stored' });
  expect(f.request.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
  for (const transport of [async () => Response.json({ account_id: 'another-account', operation: f.operation }),
    async () => Response.json({ account_id: f.intent.accountId, operation: { ...f.operation, retention_months: 2 } })]) {
    await expect(createHashbinOperation({ ...f, request: transport, purpose: 'evidence' }).reconcile(f.intent, { signal: signal() })).rejects.toThrow();
  }
  const tampered = createHashbinOperation({ ...f, purpose: 'evidence', publicTransport: async url => url.startsWith('https://hashbin.org/')
    ? Response.json({ hash_256t: f.intent.cid, size_bytes: Buffer.byteLength(f.intent.body) }) : new Response('\ufeff' + f.intent.body) });
  await expect(tampered.reconcile(f.intent, { signal: signal() })).rejects.toThrow();
  const controller = new AbortController();
  await expect(createHashbinOperation({ ...f, purpose: 'evidence', request: async () => {
    controller.abort(); return Response.json({ account_id: f.intent.accountId, operation: f.operation });
  } }).reconcile(f.intent, { signal: controller.signal })).rejects.toThrow();
});

it('recovery asks only for the exact read operation, and refuses widened budgets or powers', async () => {
  const { intent } = await fixture();
  const connection = () => ({ audiences: ['hashbin.org'], grants: evidenceRecoveryGrants(intent).map(({ audience: _a, ...grant }) => grant) });
  expect(verifiesEvidenceRecovery(connection(), intent)).toBe(true);
  for (const change of [v => v.grants[0].actions.push('hashbin:content:write'), v => { v.grants[0].resources = ['*']; },
    v => { v.grants[0].limits.spend_usd_per_month = 1; }, v => { v.grants[0].require = {}; }, v => v.audiences.push('devicebasedauth.org'),
    v => { delete v.grants[0].limits.uses; }, v => { v.grants[0].limits.uses.count = 21; },
    v => { v.grants[0].limits.uses.per = 'day'; }, v => { v.grants[0].limits.uses.extra = true; }]) {
    const value = connection(); change(value); expect(verifiesEvidenceRecovery(value, intent)).toBe(false);
  }
});

it('publishing requires bounded receipt reads distinct from read-only recovery', async () => {
  const { intent } = await fixture(), connection = () => ({ audiences: ['hashbin.org'], grants: operationApproval(intent) });
  expect(verifiesOperationApproval(connection(), intent)).toBe(true);
  expect(connection().grants[1].limits.uses).not.toEqual(evidenceRecoveryGrants(intent)[0].limits.uses);
  for (const change of [v => { delete v.grants[1].limits.uses; }, v => { v.grants[1].limits.uses.count = 7; },
    v => { v.grants[1].limits.uses.count = 0; }, v => { v.grants[1].limits.uses.per = 'day'; },
    v => { v.grants[1].limits.extra = true; }, v => { v.grants[1].require = {}; }]) {
    const value = connection(); change(value); expect(verifiesOperationApproval(value, intent)).toBe(false);
  }
});
