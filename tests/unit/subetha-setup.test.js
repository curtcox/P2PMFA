import { describe, expect, it } from 'vitest';
import { createSubethaSetup, subscriptionBinding, verifyPrivateTopic } from '../../app/js/providers/subetha-setup.js';
import { providerFixture, signal } from './provider-helpers.js';

const reader = 'acct_01K00000000000000000000000';
const config = { topic: '@owner/alerts', actorHandle: 'owner', purpose: 'send', readerAccountId: reader };
const meta = { name: config.topic, owner: 'acct_01K00000000000000000000001', policy: {
  public_read: false, allowed_readers: [reader], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 1000,
} };

describe('verified private topic setup', () => {
  it('pins owner identity and reads the authoritative private policy without changing it', async () => {
    const f = providerFixture(url => url.endsWith('whoami') ? Response.json({ handle: 'owner' }) : Response.json(meta));
    expect(await createSubethaSetup(config, f).check({ signal: signal() })).toEqual({ topic: config.topic, owner: meta.owner });
    expect(f.transport.mock.calls.map(([url, opts]) => [url, opts.method])).toEqual([
      ['https://subetha.us/v1/whoami', 'GET'], ['https://subetha.us/v1/topics/%40owner%2Falerts', 'GET'],
    ]);
  });

  it('rejects public access, extra readers/publishers, external transports and unbounded costs or retention', () => {
    const binding = subscriptionBinding(config);
    for (const policy of [{ public_read: true }, { public_publish: true }, { allowed_readers: [] },
      { allowed_readers: [reader, 'other'] }, { allowed_publishers: ['*'] }, { email_senders: ['*'] },
      { allow_transports: ['poll', 'sms'] }, { allow_transports: undefined }, { deny_transports: ['poll'] }, { paused: true },
      { retention_s: 601 }, { max_cost_per_message_micros: undefined }, { max_cost_per_message_micros: 10001 }]) {
      expect(() => verifyPrivateTopic({ ...meta, policy: { ...meta.policy, ...policy } }, binding)).toThrow();
    }
    expect(() => verifyPrivateTopic({ ...meta, name: '@other/alerts' }, binding)).toThrow();
    expect(() => subscriptionBinding({ ...config, actorHandle: 'another' })).toThrow();
    expect(() => subscriptionBinding({ ...config, readerAccountId: 'user-input' })).toThrow();
  });

  it('refuses account substitution and stopped consent before inspecting a topic', async () => {
    const f = providerFixture(() => Response.json({ handle: 'other' }));
    await expect(createSubethaSetup(config, f).check({ signal: signal() })).rejects.toThrow('account changed');
    expect(f.transport).toHaveBeenCalledTimes(1);
    f.controls.stopAll();
    await expect(createSubethaSetup(config, f).check({ signal: signal() })).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.transport).toHaveBeenCalledTimes(1);
  });
});

it('binds a receiver-owned inbox to one paired publisher/reader and only poll plus Web Push', () => {
  const receiver = subscriptionBinding({ topic: '@receiver/alerts', actorHandle: 'receiver', purpose: 'receive',
    topology: 'receiver-inbox', peerAccountId: reader });
  const value = { name: receiver.topic, owner: meta.owner, policy: { ...meta.policy,
    allowed_publishers: [reader], allow_transports: ['poll', 'webpush'] } };
  expect(verifyPrivateTopic(value, receiver)).toEqual({ topic: receiver.topic, owner: meta.owner });
  for (const policy of [{ allowed_publishers: [] }, { allowed_publishers: [reader, '*'] },
    { allow_transports: ['poll', 'webpush', 'sms'] }, { deny_transports: ['webpush'] }]) {
    expect(() => verifyPrivateTopic({ ...value, policy: { ...value.policy, ...policy } }, receiver)).toThrow();
  }
  expect(() => subscriptionBinding({ ...receiver, actorHandle: 'other' })).toThrow();
  expect(subscriptionBinding({ topic: '@receiver/alerts', actorHandle: 'sender', purpose: 'send',
    topology: 'receiver-inbox', peerAccountId: meta.owner }).purpose).toBe('send');
});
