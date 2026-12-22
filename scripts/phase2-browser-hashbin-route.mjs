/** Real canonical HashBin requests from the immutable frame; never synthesize a receipt. */
import { DBA_ORIGIN, fromDbaFrame } from './phase2-browser-dba-route.mjs';
import { forwardLocal } from './phase2-forward.mjs';

export async function routeHashbinBrowser(route, sites, { name, faults, requests, failures }) {
  const request = route.request(), url = new URL(request.url());
  if (!fromDbaFrame(request) || !request.headers().authorization?.startsWith('DBA ') || !request.headers().dpop ||
      !/^\/api\/account\/circle(?:\/|$)/.test(url.pathname)) {
    failures.push('Unexpected HashBin browser request'); return route.abort('blockedbyclient');
  }
  const entry = { service: 'hashbin', account: name, method: request.method(), path: url.pathname };
  requests.push(entry);
  try {
    const response = await forwardLocal(route, sites.hashbin, url, 'hashbin');
    entry.status = response.status();
    if (!response.ok()) failures.push(`HashBin ${entry.method} ${entry.path}: HTTP ${entry.status}`);
    const fault = entry.path.endsWith('/activate') ? 'loseNextActivation' : entry.path.endsWith('/check') ? 'loseNextCircleCheck' : null;
    if (entry.method === 'POST' && response.status() === 200 && fault && faults[fault]) {
      faults[fault] = false; faults.lostCircleReplies++;
      await response.dispose(); return route.abort('failed');
    }
    return await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': DBA_ORIGIN } });
  } catch {
    failures.push('Local HashBin browser transport failed'); return route.abort('failed').catch(() => {});
  }
}
