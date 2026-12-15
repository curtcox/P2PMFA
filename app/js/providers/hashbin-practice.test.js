import { describe, expect, it } from 'vitest';
import { createHashbinPractice, newPracticeIntent, practiceApproval, practiceGrants, verifiesPracticeApproval, practiceUpload } from './hashbin-practice.js';

const gate = 'gate_0123456789ABCDEF', cid = 'AAAAAAPo' + 'A'.repeat(86);
const controls = { run: (_feature, work) => work({ signal: new AbortController().signal }) };
const signal = new AbortController().signal;
const connected = () => ({ audiences: ['hashbin.org'], grants: practiceApproval(gate, cid) });

describe('HashBin practice boundary', () => {
  it('refuses missing gates, owner alternatives, reused approvals, excess scope/budget and short waits', () => {
    expect(practiceGrants(cid)[0]).not.toHaveProperty('require'); // Person adds constraints at DBA.
    expect(verifiesPracticeApproval(connected(), gate, cid)).toBe(true);
    const changes = [
      m => delete m.grants[0].require,
      m => delete m.grants[0].resources,
      m => { m.grants[0].resources = ['*']; },
      m => { m.grants[0].resources = ['B'.repeat(94)]; },
      m => m.grants[0].resources.push('B'.repeat(94)),
      m => m.grants[0].require.gates[0].any.push('owner'),
      m => { m.grants[0].require.gates[0].any = ['gate_OTHER123456']; },
      m => { m.grants[0].require.gates_reuse_s = 30; },
      m => { m.grants[0].require.gates[0].min_wait_s = 0; },
      m => { m.grants[0].require.gates[0].on_timeout = 'allow'; },
      m => m.grants.push({ actions: ['hashbin:content:write'] }),
      m => m.grants[0].actions.push('hashbin:session'),
      m => { m.grants[0].limits.spend_usd_per_month = 1; },
      m => delete m.grants[0].limits.uses,
      m => m.audiences.push('subetha.us'),
    ];
    for (const change of changes) { const value = connected(); change(value); expect(verifiesPracticeApproval(value, gate, cid)).toBe(false); }
  });

  it('checks exact bytes independently and reconciles a lost successful reply with reads only', async () => {
    const intent = await newPracticeIntent(gate, 'initial');
    const requests = [];
    const request = async (url, options) => {
      requests.push({ url, options });
      expect(url).toBe(practiceUpload(intent.cid)); expect(options.body).toBe(intent.body);
      expect(new Headers(options.headers).has('Authorization')).toBe(false);
      throw new Error('lost reply');
    };
    let tampered = false;
    const publicTransport = async (url, options) => {
      requests.push({ url, options }); expect(options.method).toBe('GET');
      expect(options.credentials).toBe('omit');
      return url.startsWith('https://hashbin.org/') ? Response.json({ hash_256t: intent.cid, size_bytes: new TextEncoder().encode(intent.body).length })
        : new Response(tampered ? 'different bytes' : intent.body);
    };
    const adapter = createHashbinPractice({ request, publicTransport, controls });
    await expect(adapter.publish(intent, { signal })).rejects.toThrow('lost reply');
    expect(await adapter.reconcile(intent, { signal })).toMatchObject({ outcome: 'stored', cid: intent.cid });
    expect(requests.filter(x => x.options.method === 'POST')).toHaveLength(1);
    tampered = true;
    await expect(adapter.reconcile(intent, { signal })).rejects.toThrow('independently confirmed');
    await expect(adapter.publish({ ...intent, body: 'private replacement' }, { signal })).rejects.toThrow();
    expect(requests.filter(x => x.options.method === 'POST')).toHaveLength(1);
  });

  it('never treats 404, a success without matching receipt, or a stop as success', async () => {
    const intent = await newPracticeIntent(gate, 'initial');
    const absent = createHashbinPractice({ controls, request: async () => Response.json({ cid: 'wrong' }, { status: 201 }), publicTransport: async () => new Response('', { status: 404 }) });
    expect(await absent.reconcile(intent, { signal })).toMatchObject({ outcome: 'unknown' });
    await expect(absent.publish(intent, { signal })).rejects.toThrow('receipt did not match');
    await expect(absent.publish(intent, { signal: AbortSignal.abort() })).rejects.toThrow('stopped');
  });
});
