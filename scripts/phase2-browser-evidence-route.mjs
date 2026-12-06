/** Real encrypted publishing and independent public readback, with one lost final reply. */
import assert from 'node:assert/strict';
import { DBA_ORIGIN, fromDbaFrame } from './phase2-browser-dba-route.mjs';
import { operationUrl } from '../app/js/providers/hashbin-operation.js';

export async function routeEvidenceBrowser(context, sites, appOrigin, intent, account) {
  const requests = [], failures = [];
  const state = { requests, failures, lost: 0, receipt: null, downloaded: null };
  const handle = async route => {
    let entry;
    try {
      const request = route.request(), url = new URL(request.url()), headers = request.headers();
      const operation = [operationUrl(intent), operationUrl({ ...intent, accountId: account })].includes(url.href);
      const meta = url.href === `https://hashbin.org/api/content/${intent.cid}`, raw = url.href === `https://256t.us/${intent.cid}`;
      assert(operation || meta || raw, 'Only this encrypted operation and exact public bytes may be requested');
      const framed = fromDbaFrame(request);
      assert(operation ? framed && headers.authorization?.startsWith('DBA ') && headers.dpop : !framed && !headers.authorization && !headers.dpop);
      assert(request.method() === 'GET' || operation && request.method() === 'POST');
      if (request.method() === 'POST') assert.equal(request.postData(), intent.body, 'Only unchanged ciphertext may be posted');
      entry = { method: request.method(), path: url.pathname, kind: operation ? 'operation' : raw ? 'raw' : 'metadata' };
      requests.push(entry);
      const response = await route.fetch({ url: sites.hashbin + url.pathname + url.search,
        ...(raw ? {} : { headers: { ...headers, 'X-P2PMFA-Browser-Origin': 'https://hashbin.org' } }), maxRedirects: 0, maxRetries: 0, timeout: 15000 });
      entry.status = response.status();
      if (operation) {
        const reply = await response.json();
        entry.code = reply.code || reply.dba_code;
        if (entry.status === 403 && reply.code === 'gate_pending') entry.pending = reply.gate_request;
        else {
          assert.equal(entry.status, entry.method === 'POST' ? 201 : 200, 'Unexpected actual operation status');
          if (entry.method === 'POST') {
            assert.equal(state.lost, 0, 'Only one paid success is permitted');
            state.receipt = reply; state.lost++;
            await response.dispose(); return route.abort('failed');
          }
        }
      } else {
        assert.equal(entry.status, 200, 'Exact public readback must succeed');
        if (raw) state.downloaded = await response.body();
      }
      await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': framed ? DBA_ORIGIN : appOrigin } });
    } catch {
      failures.push(`Encrypted publishing transport failed (${entry?.kind || 'destination'}: ${entry?.status || 'no response'})`);
      await route.abort('failed').catch(() => {});
    }
  };
  await context.route('https://hashbin.org/**', handle);
  await context.route('https://256t.us/**', handle);
  return state;
}
