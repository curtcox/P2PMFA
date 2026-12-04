import { routeProvider } from './provider-route.js';
import { expect } from '@playwright/test';

export const gate = 'gate_0123456789ABCDEF';
export async function setupPublishing(page, context, service, { purpose = 'practice' } = {}) {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.exposeBinding('practiceDba', async (_source, m) => {
    if (m.type === 'connect') {
      service.connections++; service.requestedGrants = structuredClone(m.grants);
      return { audiences: [...new Set(m.grants.map(g => g.audience))], grants: m.grants.map(({ audience: _audience, ...grant }) => {
        if (service.widenRecovery && grant.actions.includes('hashbin:uploads:read')) return { ...grant, actions: [...grant.actions, 'hashbin:content:write'] };
        if (!grant.actions.includes('hashbin:content:write')) return grant;
        if (service.resources === null) delete grant.resources;
        else if (service.resources !== undefined) grant.resources = service.resources;
        return { ...grant, require: { gates: [{ any: service.unsafe ? [gate, 'owner'] : [gate], timeout_s: 240, min_wait_s: 15, on_timeout: 'deny' }], gates_reuse_s: 0 } };
      }) };
    }
    const u = new URL(m.url);
    if (u.origin === 'https://devicebasedauth.org') {
      expect(u.pathname).toBe(`/api/v1/circles/${gate}/policy`); expect(m.method).toBe('GET');
      service.policyReads = (service.policyReads || 0) + 1;
      if (service.policyPause) await service.policyPause();
      if (service.policyError) throw new Error('Policy unavailable');
      return { version: 1, account: service.dbaAccount || 'circle-owner', checked_at: Date.now(), cost_microdollars: 9,
        pending_change: service.pendingChange || null, pending_notice: null,
        gate: { id: gate, kind: 'circle', state: 'active', policy_version: 3, n: 2, min_wait_s: 30,
          member_count: 2, approval_authority_count: 2, receiving_approver_count: 2, receiving_veto_count: 2, ...service.policy } };
    }
    expect(u.origin).toBe('https://hashbin.org');
    expect(m.headers).not.toHaveProperty('authorization');
    const parts = u.pathname.split('/'), cid = parts[3], id = parts[5];
    expect(parts[4]).toBe('operations');
    service.operations ||= {};
    const account = service.account || 'practice-account';
    if (u.searchParams.has('expected_account') && u.searchParams.get('expected_account') !== account) throw new Error('Account changed');
    if (m.method === 'GET') return { account_id: account, operation: service.operations[id] || null };
    service.posts++; service.body = m.body;
    expect(await page.evaluate(async ({ body, purpose }) => purpose === 'evidence' ? (await import('/js/evidence-publication.js')).evidenceCid(body) : (await import('/js/providers/hashbin-practice.js')).practiceCid(body), { body: m.body, purpose })).toBe(cid);
    service.cid = cid;
    const descriptor = { version: 1, id, cid, retention_months: Number(u.searchParams.get('retention_months')),
      max_cost_cents: Number(u.searchParams.get('max_cost_cents')), content_type: u.searchParams.get('content_type') };
    const operation = { ...descriptor, state: 'stored', receipt: { cid, size_bytes: Buffer.byteLength(m.body), cost_cents: 1,
      expires_at: new Date(Date.now() + 30 * 86400000).toISOString() } };
    service.operations[id] = operation;
    if (service.pause) await service.pause();
    if (service.lose) throw new Error('lost successful reply');
    return { account_id: account, operation, cost_cents: 1 };
  });
  await context.route('https://devicebasedauth.org/frame/v1.*/', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>
    addEventListener('message', e => {
      if(e.source!==parent || e.data.dba!=='frame') return;
      const p=e.ports[0]; p.onmessage=async e=>{
        const m=e.data;
        if(m.type==='hello') p.postMessage({type:'ready',v:1,release:location.pathname.includes('v1.3')?'1.3':'1.2',embedder:location.ancestorOrigins[0],storage:'persistent'});
        if(m.type==='connect') { const c=await practiceDba(m); p.postMessage({type:'connected',...c,expires_at:Math.floor(Date.now()/1000)+600}); }
        if(m.type==='request') { try {const r=await practiceDba(m);p.postMessage({type:'head',id:m.id,status:m.method==='POST'?201:200,headers:{'content-type':'application/json','cache-control':'no-store'}});p.postMessage({type:'chunk',id:m.id,bytes:new TextEncoder().encode(JSON.stringify(r))});p.postMessage({type:'end',id:m.id});}catch{p.postMessage({type:'error',id:m.id,code:'network_error'});} }
      };p.start();
    });</script>` }));
  await routeProvider(context, 'https://hashbin.org/api/content/**', route => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ hash_256t: service.cid, size_bytes: Buffer.byteLength(service.body || '') }) }));
  await routeProvider(context, 'https://256t.us/**', route => route.fulfill({ contentType: 'text/plain', body: service.body || '' }));
  await page.goto('/'); await page.evaluate(async () => (await import('/js/store.js')).setSetting('myName', 'Test'));
  await page.goto(purpose === 'evidence' ? '/#/evidence/publish' : '/#/practice-publish');
}
