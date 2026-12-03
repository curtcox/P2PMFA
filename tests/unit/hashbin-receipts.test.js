import { describe, expect, it, vi } from 'vitest';
import { createHashbinPractice, newPracticeIntent } from '../../app/js/providers/hashbin-practice.js';

const gate = 'gate_0123456789ABCDEF';
const controls = { run: (_feature, work) => work({ signal: new AbortController().signal }) };
const signal = () => new AbortController().signal;
const size = body => new TextEncoder().encode(body).length;
const metadata = intent => Response.json({ hash_256t: intent.cid, size_bytes: size(intent.body) });
const receipt = intent => Response.json({ cid: intent.cid, size_bytes: size(intent.body), cost_cents: 1 }, { status: 201 });
const readback = intent => url => url.startsWith('https://hashbin.org/') ? metadata(intent) : new Response(intent.body);

describe('HashBin exact practice receipts', () => {
  it('confirms a matching upload receipt and independent bytes with a one-cent charge', async () => {
    const intent = await newPracticeIntent(gate, 'initial');
    const publicTransport = vi.fn(readback(intent));
    const adapter = createHashbinPractice({ controls, request: async () => receipt(intent), publicTransport });
    expect(await adapter.publish(intent, { signal: signal() })).toEqual({ outcome: 'stored', cid: intent.cid,
      url: `https://256t.us/${intent.cid}`, costCents: 1 });
    expect(publicTransport.mock.calls.map(([url]) => url)).toEqual([
      `https://hashbin.org/api/content/${intent.cid}`, `https://256t.us/${intent.cid}`,
    ]);
  });

  it('rejects a leading UTF-8 BOM even when text decoding would strip it', async () => {
    const intent = await newPracticeIntent(gate, 'initial');
    const adapter = createHashbinPractice({ controls, request: async () => receipt(intent),
      publicTransport: async url => url.startsWith('https://hashbin.org/') ? metadata(intent) : new Response(`\uFEFF${intent.body}`) });
    await expect(adapter.publish(intent, { signal: signal() })).rejects.toThrow();
    await expect(adapter.reconcile(intent, { signal: signal() })).rejects.toThrow();
  });

  it('keeps validated practice bytes fixed while the sharing journal is pending', async () => {
    for (const method of ['publish', 'reconcile']) {
      const intent = await newPracticeIntent(gate, 'initial'), expected = { ...intent };
      const request = vi.fn(async (_url, opts) => {
        expect(opts.body).toBe(expected.body);
        return receipt(expected);
      });
      const publicTransport = vi.fn(readback(expected));
      const adapter = createHashbinPractice({ request, publicTransport, controls: {
        run: async (_feature, work) => {
          intent.body = 'Unreviewed private replacement. '.repeat(4); intent.cid = 'changed';
          return work({ signal: signal() });
        },
      } });
      await expect(adapter[method](intent, { signal: signal() })).resolves.toMatchObject({ outcome: 'stored', cid: expected.cid });
      expect(publicTransport.mock.calls[0][0]).toBe(`https://hashbin.org/api/content/${expected.cid}`);
    }
  });

  it('stops before the next public read and rejects late completed byte replies', async () => {
    for (const stopOn of ['metadata', 'bytes']) {
      const intent = await newPracticeIntent(gate, 'initial'), controller = new AbortController();
      const publicTransport = vi.fn(async url => {
        const meta = url.startsWith('https://hashbin.org/');
        if (meta === (stopOn === 'metadata')) controller.abort();
        // Deliberately ignores the supplied signal to exercise the adapter's own fence.
        return meta ? metadata(intent) : new Response(intent.body);
      });
      const adapter = createHashbinPractice({ controls, request: async () => receipt(intent), publicTransport });
      await expect(adapter.reconcile(intent, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
      expect(publicTransport).toHaveBeenCalledTimes(stopOn === 'metadata' ? 1 : 2);
    }
  });

  it('does not dispatch if the caller stops while the journal is pending', async () => {
    const intent = await newPracticeIntent(gate, 'initial'), controller = new AbortController();
    const request = vi.fn(async () => receipt(intent));
    const adapter = createHashbinPractice({ request, publicTransport: readback(intent), controls: {
      run: (_feature, work) => { controller.abort(); return work({ signal: signal() }); },
    } });
    await expect(adapter.publish(intent, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects malformed or non-JSON receipts without disclosing provider response text', async () => {
    const intent = await newPracticeIntent(gate, 'initial'), secret = 'sensitive-provider-text';
    for (const method of ['publish', 'reconcile']) {
      for (const bad of [() => new Response(`{"${secret}":`, { status: 201, headers: { 'Content-Type': 'application/json' } }),
        () => new Response(JSON.stringify({ cid: intent.cid, size_bytes: size(intent.body), cost_cents: 1,
          hash_256t: intent.cid }), { status: 201, headers: { 'Content-Type': 'text/html' } })]) {
        const adapter = createHashbinPractice({ controls, request: async () => bad(), publicTransport: async () => {
          const response = bad(); return new Response(response.body, { headers: response.headers });
        } });
        await expect(adapter[method](intent, { signal: signal() })).rejects.toThrow(/Invalid practice reply/);
      }
    }
  });

  it('leaves a rate-limited read unconfirmed without publishing or retrying', async () => {
    const intent = await newPracticeIntent(gate, 'initial'), request = vi.fn();
    const publicTransport = vi.fn(async url => url.startsWith('https://hashbin.org/') ? metadata(intent)
      : Response.json({ error: 'rate_limit_exceeded' }, { status: 429 }));
    const adapter = createHashbinPractice({ controls, request, publicTransport });
    await expect(adapter.reconcile(intent, { signal: signal() })).rejects.toThrow('readback was not confirmed');
    expect(request).not.toHaveBeenCalled();
    expect(publicTransport).toHaveBeenCalledTimes(2);
  });
});
