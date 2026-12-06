import { expect } from '@playwright/test';
export const bindingSetup = { version: 1, service: 'hashbin.org', binding: '00000000-0000-4000-8000-000000000001', gate: 'gate_0123456789ABCDEF',
  account_id: 'hashbin-owner', dba_account: 'dba-owner', issuer: 'https://devicebasedauth.org', price_microdollars: 100, scopes: ['content:write', 'content:extend'] };
export async function setupBinding(page, context, service = {}) {
  service.posts ||= []; service.connections ||= []; service.reads ||= [];
  const s = bindingSetup;
  const draft = { version: 1, id: s.binding, gate: s.gate, account: s.dba_account, service_account: s.account_id, issuer: s.issuer, scopes: s.scopes, price_microdollars: s.price_microdollars };
  const view = () => ({ version: 1, local: true, account_id: service.account || s.account_id, resource: `service-circle:${s.binding}:${s.gate}:${s.account_id}`,
    draft: { ...draft, ...service.draft }, binding: service.binding || null });
  await context.exposeBinding('bindingDba', async (_source, m) => {
    if (m.type === 'connect') {
      service.connections.push(m.grants);
      const grants = m.grants.map(({ audience: _a, ...g }) => g);
      if (service.broad) grants[0].actions.push('hashbin:session');
      return { audiences: [...new Set(m.grants.map(g => g.audience))], grants };
    }
    const u = new URL(m.url);
    if (u.origin === 'https://devicebasedauth.org') {
      expect(u.pathname).toBe(`/api/v1/circles/${s.gate}/policy`); service.reads.push('policy');
      return { version: 1, account: service.policyAccount || s.dba_account, checked_at: Date.now(), pending_change: service.pending || null, pending_notice: null, cost_microdollars: 9,
        gate: { id: s.gate, kind: 'circle', state: 'active', policy_version: 1, n: 2, min_wait_s: 3600, member_count: 2,
          approval_authority_count: 2, receiving_approver_count: 2, receiving_veto_count: 2, ...service.policy } };
    }
    expect(u.origin).toBe('https://hashbin.org');
    if (m.method === 'GET') {
      service.reads.push(u.pathname); expect(u.searchParams.get('expected_account')).toBe(s.account_id);
      if (u.pathname.endsWith('/review')) {
        if (service.reviewError) throw new Error('unknown');
        const now = Date.now(), b = service.binding;
        if (!b) throw new Error('not activated');
        const provider = { account: s.dba_account, checked_at: now, binding: { id: s.binding, gate: s.gate, audience: 'hashbin.org', service_account: s.account_id,
          state: service.released ? 'released' : 'active', created_at: b.provider_created_at, released_at: service.released ? service.releaseAt ||= now : null }, release: service.release || null };
        return { ...view(), provider };
      }
      return view();
    }
    service.posts.push({ path: u.pathname, body: JSON.parse(m.body) });
    if (u.pathname.endsWith('/activate')) {
      const now = Date.now(); service.binding = { ...draft, state: 'active', created_at: now, provider_created_at: now, checked_at: now, released_at: null };
      if (service.pause) await service.pause();
      if (service.lose) throw new Error('lost success');
      return (({ version: _v, local: _l, ...v }) => v)(view());
    }
    expect(u.pathname).toBe(`/api/account/circle/${s.binding}/check`);
    Object.assign(service.binding, { state: service.released ? 'released' : 'active', checked_at: Date.now(), released_at: service.released ? service.releaseAt : null });
    if (service.loseCheck) throw new Error('lost status update');
    return view();
  });
  await context.route('https://devicebasedauth.org/frame/v1.*/', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>
    addEventListener('message',e=>{if(e.source!==parent||e.data.dba!=='frame')return;const p=e.ports[0];p.onmessage=async e=>{const m=e.data;
      if(m.type==='hello')p.postMessage({type:'ready',v:1,release:location.pathname.includes('v1.3')?'1.3':'1.2',embedder:location.ancestorOrigins[0],storage:'persistent'});
      if(m.type==='connect'){const c=await bindingDba(m);p.postMessage({type:'connected',...c,expires_at:Math.floor(Date.now()/1000)+600});}
      if(m.type==='request'){try{const r=await bindingDba(m);p.postMessage({type:'head',id:m.id,status:200,headers:{'content-type':'application/json','cache-control':'no-store'}});p.postMessage({type:'chunk',id:m.id,bytes:new TextEncoder().encode(JSON.stringify(r))});p.postMessage({type:'end',id:m.id});}catch{p.postMessage({type:'error',id:m.id});}}
    };p.start();});</script>` }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.evaluate(async () => (await import('/js/store.js')).setSetting('myName', 'Test'));
  await page.goto('/#/account-circle'); return service;
}
export async function importBinding(page, setup = bindingSetup) {
  await page.getByTestId('binding-draft').fill(JSON.stringify(setup)); await page.getByTestId('binding-import').click();
  await expect(page.getByTestId('binding-status')).toContainText('Draft saved locally');
  await expect(page.getByTestId('binding-draft')).toHaveValue(''); await page.getByTestId('binding-consent').check();
}
export const rows = page => page.evaluate(async () => (await import('/js/account-circle-storage.js')).listAccountCircles());
