import { describe, expect, it } from 'vitest';
import { SERVICES } from '../app/js/services.js';
import { BROWSER_ORIGIN_HEADER, forwardLocal } from './phase2-forward.mjs';

const url = new URL('/api/x?y=1', SERVICES.hashbin);
const route = { request: () => ({ headers: () => ({ dpop: 'proof' }) }), fetch: (options) => options };

describe('Phase 2 request forwarding', () => {
  it('sends one unretried, unredirected request to the local Worker, tagged with the real origin', () => {
    expect(forwardLocal(route, 'http://localhost:18871', url, 'hashbin')).toEqual({
      url: 'http://localhost:18871/api/x?y=1', headers: { dpop: 'proof', [BROWSER_ORIGIN_HEADER]: SERVICES.hashbin },
      maxRedirects: 0, maxRetries: 0, timeout: 15000,
    });
    expect(forwardLocal(route, 'http://localhost:18871', url, null).headers).toEqual({ dpop: 'proof' });
  });

  it('refuses any destination that is not this machine', () => {
    for (const bad of [SERVICES.hashbin, 'https://localhost:1', 'http://localhost:1/path', 'http://127.0.0.1:1']) {
      expect(() => forwardLocal(route, bad, url, 'hashbin'), bad).toThrow('local Worker');
    }
  });
});
