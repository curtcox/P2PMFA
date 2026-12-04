import { expect, it, vi } from 'vitest';
import { newPracticeIntent } from './hashbin-practice.js';
import { createHashbinOperation, operationApproval, operationResource, operationDescriptor, verifiesOperationApproval } from './hashbin-operation.js';

const gate = 'gate_0123456789ABCDEF', signal = () => new AbortController().signal;
const controls = { run: (_feature, work) => work({ signal: signal() }) };
async function fixture() {
  const intent = { ...await newPracticeIntent(gate, 'initial'), operationVersion: 1, accountId: 'original-account' };
  const operation = { ...operationDescriptor(intent), state: 'stored', receipt: { cid: intent.cid, cost_cents: 1,
    size_bytes: new TextEncoder().encode(intent.body).length, expires_at: '2030-01-01T00:00:00.000Z' } };
  let saved = null; const account = intent.accountId;
  const request = vi.fn(async (_url, options) => {
    if (options.method === 'POST') saved = operation;
    return Response.json({ account_id: account, operation: saved }, { status: options.method === 'POST' ? 201 : 200 });
  });
  const publicTransport = vi.fn(async url => url.startsWith('https://hashbin.org/')
    ? Response.json({ hash_256t: intent.cid, size_bytes: operation.receipt.size_bytes }) : new Response(intent.body));
  return { intent, operation, request, publicTransport, setStored: () => { saved = operation; } };
}

it('requires one exact operation write permission plus its separate read permission', async () => {
  const { intent } = await fixture(), connection = () => ({ audiences: ['hashbin.org'], grants: operationApproval(intent) });
  expect(operationResource(intent).length).toBeLessThanOrEqual(256);
  expect(verifiesOperationApproval(connection(), intent)).toBe(true);
  for (const change of [v => v.grants.pop(), v => v.grants[1].actions.push('hashbin:session'), v => { v.grants[1].resources = ['*']; },
    v => { v.grants[0].resources = [intent.cid]; }, v => { v.grants[0].resources = [operationResource(intent).replace('retention_months=1', 'retention_months=2')]; },
    v => { v.grants[0].limits.uses.count = 2; }, v => v.grants[0].require.gates[0].any.push('owner')]) {
    const value = connection(); change(value); expect(verifiesOperationApproval(value, intent)).toBe(false);
  }
});

it('confirms the independent operation receipt and exact public bytes, then recovers reads without POST', async () => {
  const f = await fixture(), adapter = createHashbinOperation({ ...f, controls });
  const result = await adapter.publish(f.intent, { signal: signal() });
  expect(result).toMatchObject({ outcome: 'stored', costCents: 1, operationReceipt: { accountId: f.intent.accountId, operation: f.operation } });
  expect(f.request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'POST', 'GET']);
  expect(await adapter.reconcile(f.intent, { signal: signal() })).toMatchObject({ outcome: 'stored', costCents: 1 });
  expect(f.request.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
});

it('lost successful replies recover the original charge without repeating the paid operation', async () => {
  const f = await fixture(), send = f.request;
  const request = vi.fn(async (url, options) => {
    const response = await send(url, options);
    if (options.method === 'POST') throw new Error('invented lost success');
    return response;
  });
  const adapter = createHashbinOperation({ ...f, request, controls });
  await expect(adapter.publish(f.intent, { signal: signal() })).rejects.toThrow('lost success');
  await expect(adapter.reconcile(f.intent, { signal: signal() })).resolves.toMatchObject({ outcome: 'stored', costCents: 1 });
  expect(request.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
});

it('runs the live policy and durable claim hook immediately before dispatch, with abort fencing', async () => {
  for (const abort of [false, true]) {
    const f = await fixture(), controller = new AbortController(), adapter = createHashbinOperation({ ...f, controls });
    const beforeDispatch = vi.fn(async () => {
      expect(f.request.mock.calls.map(([, o]) => o.method)).toEqual(['GET']);
      if (abort) controller.abort(); else throw new Error('Circle changed');
    });
    await expect(adapter.publish(f.intent, { signal: controller.signal, beforeDispatch })).rejects.toThrow();
    expect(beforeDispatch).toHaveBeenCalledTimes(1);
    expect(f.request.mock.calls.map(([, o]) => o.method)).toEqual(['GET']);
    expect(f.publicTransport).not.toHaveBeenCalled();
  }
});

it('absent or claimed-without-receipt operations remain unknown without publishing or public readback', async () => {
  const f = await fixture();
  for (const operation of [null, { ...f.operation, state: 'unconfirmed', receipt: null }]) {
    const request = vi.fn(async () => Response.json({ account_id: f.intent.accountId, operation }));
    const adapter = createHashbinOperation({ ...f, request, controls });
    expect(await adapter.reconcile(f.intent, { signal: signal() })).toMatchObject({ outcome: 'unknown' });
    expect(request.mock.calls.every(([, options]) => options.method === 'GET')).toBe(true);
  }
  expect(f.publicTransport).not.toHaveBeenCalled();
});

it('refuses substituted accounts, operation parameters, receipts and byte readbacks', async () => {
  const f = await fixture();
  for (const change of [v => { v.account_id = 'other-account'; }, v => { v.operation.id = crypto.randomUUID(); },
    v => { v.operation.retention_months = 2; }, v => { v.operation.max_cost_cents = 2; }, v => { v.operation.content_type = 'application/json'; },
    v => { v.operation.receipt.cost_cents = 2; }, v => { v.operation.receipt.size_bytes++; }, v => { v.operation.claim = 'internal-token'; }]) {
    const value = { account_id: f.intent.accountId, operation: structuredClone(f.operation) }; change(value);
    const adapter = createHashbinOperation({ ...f, controls, request: async () => Response.json(value) });
    await expect(adapter.reconcile(f.intent, { signal: signal() })).rejects.toThrow();
  }
  f.setStored();
  const adapter = createHashbinOperation({ ...f, controls, publicTransport: async url => url.startsWith('https://hashbin.org/')
    ? Response.json({ hash_256t: f.intent.cid, size_bytes: f.operation.receipt.size_bytes }) : new Response('substituted') });
  await expect(adapter.reconcile(f.intent, { signal: signal() })).rejects.toThrow();
});

it('pins operation and account while consent awaits, and suppresses late results after stop', async () => {
  const f = await fixture(); f.setStored(); const original = { ...f.intent };
  const adapter = createHashbinOperation({ ...f, controls: { run: (_feature, work) => {
    f.intent.id = crypto.randomUUID(); f.intent.accountId = 'changed'; return work({ signal: signal() });
  } } });
  await expect(adapter.reconcile(f.intent, { signal: signal() })).resolves.toMatchObject({ outcome: 'stored' });
  expect(f.request.mock.calls[0][0]).toContain(original.id);
  const controller = new AbortController();
  const stopped = createHashbinOperation({ ...f, controls, request: async () => { controller.abort(); return Response.json({ account_id: original.accountId, operation: f.operation }); } });
  await expect(stopped.reconcile(original, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
});
