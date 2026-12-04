import { expect, test } from '@playwright/test';

const gate = 'gate_0123456789ABCDEF';
async function setup(page, context, service) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.exposeFunction('practiceDba', async m => {
    if (m.type === 'connect') {
      service.connections++;
      return { audiences: ['hashbin.org'], grants: m.grants.map(({ audience: _audience, ...grant }, i) => {
        if (i !== 0) return grant;
        if (service.resources === null) delete grant.resources;
        else if (service.resources !== undefined) grant.resources = service.resources;
        return { ...grant, require: { gates: [{ any: service.unsafe ? [gate, 'owner'] : [gate], timeout_s: 240, min_wait_s: 15, on_timeout: 'deny' }], gates_reuse_s: 0 } };
      }) };
    }
    const u = new URL(m.url); expect(u.origin).toBe('https://hashbin.org');
    expect(m.headers).not.toHaveProperty('authorization');
    const parts = u.pathname.split('/'), cid = parts[3], id = parts[5];
    expect(parts[4]).toBe('operations');
    service.operations ||= {};
    const account = service.account || 'practice-account';
    if (u.searchParams.has('expected_account') && u.searchParams.get('expected_account') !== account) throw new Error('Account changed');
    if (m.method === 'GET') return { account_id: account, operation: service.operations[id] || null };
    service.posts++; service.body = m.body;
    expect(await page.evaluate(async body => (await import('/js/providers/hashbin-practice.js')).practiceCid(body), m.body)).toBe(cid);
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
  await context.route('https://devicebasedauth.org/frame/v1.2/', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>
    addEventListener('message', e => {
      if(e.source!==parent || e.data.dba!=='frame') return;
      const p=e.ports[0]; p.onmessage=async e=>{
        const m=e.data;
        if(m.type==='hello') p.postMessage({type:'ready',v:1,release:'1.2',embedder:location.ancestorOrigins[0],storage:'persistent'});
        if(m.type==='connect') { const c=await practiceDba(m); p.postMessage({type:'connected',...c,expires_at:Math.floor(Date.now()/1000)+600}); }
        if(m.type==='request') { try {const r=await practiceDba(m);p.postMessage({type:'head',id:m.id,status:m.method==='POST'?201:200,headers:{'content-type':'application/json'}});p.postMessage({type:'chunk',id:m.id,bytes:new TextEncoder().encode(JSON.stringify(r))});p.postMessage({type:'end',id:m.id});}catch{p.postMessage({type:'error',id:m.id,code:'network_error'});} }
      };p.start();
    });</script>` }));
  await context.route('https://hashbin.org/api/content/**', route => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ hash_256t: service.cid, size_bytes: Buffer.byteLength(service.body || '') }) }));
  await context.route('https://256t.us/**', route => route.fulfill({ contentType: 'text/plain', body: service.body || '' }));
  await page.goto('/'); await page.evaluate(async () => (await import('/js/store.js')).setSetting('myName', 'Test'));
  await page.goto('/#/practice-publish');
}
async function prepare(page) {
  await page.getByTestId('practice-gate').fill(gate);
  await page.getByTestId('practice-circle').check();
  await page.getByTestId('practice-prepare').click();
  await expect(page.getByTestId('practice-bytes')).toContainText('P2PMFA PRACTICE ONLY');
  await page.getByTestId('practice-consent').check();
}

test('practice refuses owner alternatives; a lost upload reply survives reload and reconciles without another publish', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: true, lose: true };
  await setup(page, context, service); await prepare(page);
  await page.screenshot({ path: '/private/tmp/p2pmfa-practice-mobile.png', fullPage: true });
  expect(service.connections).toBe(0); expect(service.posts).toBe(0);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('Sign in'); expect(service.posts).toBe(0);
  service.unsafe = false;
  await page.evaluate(async () => {
    const push = await import('/js/push-inbox.js');
    await push.pushTransaction(s => { s.put('alertPush', { id: 'state', enabled: true }); s.put('alertPush', { id: 'old-device', enabled: true }); });
  });
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
  expect(service.posts).toBe(1);
  expect(await page.evaluate(async () => (await import('/js/push-inbox.js')).pushTransaction(s => [...s.tables.alertPush.values()].some(row => row.enabled)))).toBe(false);
  await expect(page.getByTestId('practice-ledger')).toContainText('Outcome unconfirmed');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('cannot be sent'); expect(service.posts).toBe(1);
  await page.reload();
  await page.getByTestId('practice-consent').check();
  await page.getByTestId('practice-recovery-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('Original account connected');
  await page.getByTestId('practice-reconcile').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Exact public practice bytes confirmed');
  expect(service.posts).toBe(1); expect(service.connections).toBe(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('practice claims are atomic across tabs and stop suppresses a late successful reply', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false, lose: false };
  let resume; service.pause = () => new Promise(resolve => { resume = resolve; });
  await setup(page, context, service); await prepare(page);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.getByTestId('practice-publish').click();
  await expect.poll(() => service.posts).toBe(1);
  const other = await context.newPage(); await other.goto('/#/practice-publish');
  const denied = await other.evaluate(async gate => {
    const m = await import('/js/practice-storage.js'), row = (await m.listPractices())[0];
    try { await m.claimPractice(row.id, gate, row.revision); return false; } catch { return true; }
  }, gate);
  expect(denied).toBe(true);
  await other.getByTestId('practice-stop').click(); resume();
  await expect(page.getByTestId('practice-status')).toContainText('Sharing is stopped');
  expect((await page.evaluate(async () => (await (await import('/js/practice-storage.js')).listPractices())[0])).state).toBe('unconfirmed');
  expect(service.posts).toBe(1);
  await other.close();
});

test('practice refuses missing, wildcard and substituted CID permissions and requires reconnecting for new bytes', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false, lose: false };
  await setup(page, context, service); await prepare(page);
  for (const resources of [null, ['*'], ['A'.repeat(94)]]) {
    service.resources = resources;
    await page.getByTestId('practice-connect').click();
    await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
    expect(service.posts).toBe(0);
  }
  service.resources = undefined;
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  const before = JSON.parse(await page.getByTestId('practice-grants').inputValue())[0].resources[0];
  await page.getByTestId('practice-prepare').click();
  await expect(page.getByTestId('practice-status')).toContainText('Prepared locally');
  const after = JSON.parse(await page.getByTestId('practice-grants').inputValue())[0].resources[0];
  expect(after).not.toBe(before);
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('Sign in');
  expect(service.posts).toBe(0);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Exact public practice bytes confirmed');
  expect(service.posts).toBe(1); expect(service.cid).toBe(after.split('/')[3]);
});

test('operation recovery refuses a changed account and preserves the original saved receipt offline', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false, lose: true };
  await setup(page, context, service); await prepare(page);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Outcome unconfirmed');
  await page.reload(); await page.getByTestId('practice-consent').check(); service.account = 'another-account';
  await page.getByTestId('practice-recovery-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
  expect(service.posts).toBe(1);
  expect(await page.evaluate(async () => (await (await import('/js/practice-storage.js')).listPractices())[0].accountId)).toBe('practice-account');
  service.account = 'practice-account';
  await page.getByTestId('practice-recovery-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('Original account connected');
  await page.getByTestId('practice-reconcile').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Original publishing charge confirmed: 1 cent.');
  const connections = service.connections;
  await context.setOffline(true); await page.reload();
  await expect(page.getByTestId('practice-ledger')).toContainText('Original publishing charge confirmed: 1 cent.');
  expect(service.posts).toBe(1); expect(service.connections).toBe(connections);
});

test('failed durable account pinning cannot authorize a publish', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false, lose: false };
  await setup(page, context, service); await prepare(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.name === 'settings' && key === 'practice-publish' && value.some(row => row.accountId)) throw new Error('Invented account pin failure');
      return put.apply(this, arguments);
    };
  });
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('Invented account pin failure');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('Sign in');
  expect(service.posts).toBe(0);
});
