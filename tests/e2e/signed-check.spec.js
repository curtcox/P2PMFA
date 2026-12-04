import { reloadOffline } from './helpers.js';
import { routeProvider } from './provider-route.js';
import { expect, test } from '@playwright/test';
import { signedFixture, incomingQuestion, peerAnswer, pairId } from './signed-check-helpers.js';

const token = `se_${'x'.repeat(40)}`;
async function setup(page, context) {
  const service = { requests: [], messages: [], drop: false, pause: null, publicRead: false };
  await routeProvider(context, 'https://subetha.us/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    service.requests.push({ method: req.method(), path });
    let value, contentType = 'application/json';
    if (path === '/v1/whoami') value = { handle: 'sender' };
    else if (path.startsWith('/v1/topics/')) value = { name: '@sender/alerts', owner: 'acct_01K00000000000000000000001',
      policy: { public_read: service.publicRead, allowed_readers: ['acct_01K00000000000000000000000'], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 1000 } };
    else if (req.method() === 'POST') {
      value = { ...req.postDataJSON(), event: 'message' }; service.messages.push(value);
      if (service.pause) await service.pause();
      if (service.drop) { service.drop = false; await route.abort('failed').catch(() => {}); return; }
    } else { contentType = 'application/x-ndjson'; value = service.messages.map(m => JSON.stringify(m)).join('\n'); }
    await route.fulfill({ status: 200, contentType, body: typeof value === 'string' ? value : JSON.stringify(value) }).catch(() => {});
  });
  const f = await signedFixture(page);
  await page.goto(`/#/p/${pairId}`); await page.getByTestId('go-signed-check').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Signed checks with Sam');
  await expect(page.getByTestId('presence-list')).toContainText('There are no signed checks');
  return { f, service };
}
async function openConnection(page) {
  const panel = page.getByTestId('signed-connection');
  if (await panel.getAttribute('open') === null) await panel.getByText('Connect my account to ask or answer', { exact: true }).click();
}
async function connect(page) {
  await openConnection(page);
  await openConnection(page);
  await page.getByTestId('signed-consent').check();
  await page.getByText('Use a short-lived SubEtha token instead', { exact: true }).click();
  await page.getByTestId('signed-token').fill(token);
  await page.getByTestId('signed-connect-token').click();
  await expect(page.getByTestId('signed-status')).toContainText('Connected. Choose a question');
  await expect(page.getByTestId('signed-token')).toHaveValue('');
}
const checks = page => page.getByTestId('presence-list');

test('a short signed question needs consent, connection and an explicit send; saved answers work offline', async ({ page, context }) => {
  const { f, service } = await setup(page, context);
  expect(service.requests).toHaveLength(0);
  await expect(page.getByTestId('presence-ask')).toBeDisabled();
  await openConnection(page);
  await page.getByTestId('signed-connect-dba').click();
  await expect(page.getByTestId('signed-status')).toContainText('Read and agree');
  expect(service.requests).toHaveLength(0);
  await connect(page); expect(service.messages).toHaveLength(0);
  await page.getByTestId('presence-ask').click();
  await expect(checks(page)).toContainText('PRACTICE. You asked about money');
  await expect(checks(page)).toContainText('Waiting for their signed answer');
  await expect(checks(page)).toContainText('stored by SubEtha. This is only a service receipt.');
  await expect(page.getByTestId('presence-ask')).toBeDisabled();
  expect(service.messages).toHaveLength(1);
  const question = await page.evaluate(async f => (await (await import('/js/presence-mailbox.js')).listPresence(f.pairId))[0], f);
  await peerAnswer(page, f, question.id);
  await expect(checks(page)).toContainText('Yes: the paired device signed this answer');
  await expect(checks(page)).toContainText('This does not approve a protected action.');
  const count = service.requests.length;
  await context.setOffline(true); await reloadOffline(page, context);
  await expect(checks(page)).toContainText('Yes: the paired device signed this answer');
  await expect(checks(page)).toContainText(service.messages[0].id);
  await expect(page.getByTestId('presence-ask')).toBeDisabled();
  expect(service.requests).toHaveLength(count);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('signed-check-mobile.png'), fullPage: true });
});

test('uncertain Yes has its own read-only receipt recovery and a separate not-me correction', async ({ page, context }) => {
  const { f, service } = await setup(page, context);
  await incomingQuestion(page, f, { kind: 'secret' });
  await expect(checks(page)).toContainText('They ask about a secret or a code');
  await expect(page.getByTestId('presence-yes')).toBeDisabled();
  await connect(page); service.drop = true;
  await page.getByTestId('presence-yes').click();
  await expect(checks(page)).toContainText('Your Yes answer: send unconfirmed');
  await expect(page.getByTestId('presence-yes')).toHaveCount(0);
  await expect(page.getByTestId('presence-not-me')).toBeEnabled();
  await page.reload(); await connect(page);
  await checks(page).getByRole('button', { name: 'Check this message’s saved receipt' }).click();
  await expect(checks(page)).toContainText('Your Yes answer: stored by SubEtha');
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
  service.drop = true;
  await page.getByTestId('presence-not-me').click();
  await expect(checks(page)).toContainText('You chose That was not me.');
  await expect(checks(page)).toContainText('Your not-me answer: send unconfirmed');
  await expect(page.getByTestId('presence-yes')).toHaveCount(0);
  await expect(page.getByTestId('presence-not-me')).toHaveCount(0);
  await checks(page).getByRole('button', { name: 'Check this message’s saved receipt' }).click();
  await expect(checks(page)).toContainText('Your not-me answer: stored by SubEtha');
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(2);
});

test('a question with a lost reply stays pending after reload and recovers without another POST', async ({ page, context }) => {
  const { service } = await setup(page, context); await connect(page); service.drop = true;
  await page.getByTestId('presence-practice').uncheck();
  await page.getByTestId('presence-kind').selectOption('pickup');
  await page.getByTestId('presence-ask').click();
  await expect(checks(page)).toContainText('Your question: send unconfirmed');
  await page.reload(); await connect(page);
  await page.getByTestId('presence-practice').uncheck(); await page.getByTestId('presence-kind').selectOption('pickup');
  await expect(page.getByTestId('presence-ask')).toBeDisabled();
  await checks(page).getByRole('button', { name: 'Check this message’s saved receipt' }).click();
  await expect(checks(page)).toContainText('Your question: stored by SubEtha');
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
  await expect(checks(page)).toContainText('Waiting for their signed answer');
});

test('expired checks show no current answer and never offer reply buttons', async ({ page, context }) => {
  const { f, service } = await setup(page, context);
  await incomingQuestion(page, f); await connect(page);
  await expect(page.getByTestId('presence-yes')).toBeEnabled();
  await page.evaluate(async () => (await import('/js/alert-storage.js')).alertTransaction(state => {
    for (const row of state.tables.presence.values()) state.put('presence', { ...row, expires: state.time - 1 });
  }));
  await expect(checks(page)).toContainText('No current answer. Slow down and use another way.');
  await expect(page.getByTestId('presence-yes')).toHaveCount(0);
  await expect(page.getByTestId('presence-not-me')).toHaveCount(0);
  expect(service.messages).toHaveLength(0);
});

test('saved checks remain readable without a sending route or after sharing stops', async ({ page, context }) => {
  const { f, service } = await setup(page, context); await incomingQuestion(page, f, { practice: true });
  await page.getByTestId('signed-stop').click();
  await expect(checks(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('No verified sending route is ready.', { exact: false })).toBeVisible();
  await expect(checks(page)).toContainText('PRACTICE. They ask about money');
  await expect(page.getByTestId('presence-yes')).toBeDisabled();
  expect(service.requests).toHaveLength(0);
});

test('signing setup is required and incoming saved alerts link to the short checks page', async ({ page, context }) => {
  const { f, service } = await setup(page, context); await incomingQuestion(page, f);
  await page.getByTestId('signed-inbox').click();
  await page.getByTestId('inbox-items').getByRole('button', { name: 'Open this saved alert' }).last().click();
  await page.getByRole('link', { name: 'Read signed questions and answers' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Signed checks with Sam');
  await page.evaluate(async pairId => {
    const s = await import('/js/store.js'), pair = await s.getPair(pairId); delete pair.presence; await s.putPair(pair);
  }, pairId);
  await page.reload(); await expect(page.getByTestId('signed-setup')).toBeVisible();
  await expect(page.getByTestId('presence-ask')).toHaveCount(0);
  expect(service.requests).toHaveLength(0);
});

for (const interruption of ['navigation', 'hide', 'cross-tab stop']) test(`${interruption} while signing prevents a late question and clears the session`, async ({ page, context }) => {
  const { f, service } = await setup(page, context); await connect(page);
  await page.getByTestId('signed-token').fill(token);
  await page.evaluate(() => {
    window.originalSign = crypto.subtle.sign.bind(crypto.subtle);
    crypto.subtle.sign = async (...args) => {
      const bytes = await window.originalSign(...args); window.signStarted = true;
      await new Promise(resolve => { window.releaseSign = resolve; }); return bytes;
    };
  });
  await page.getByTestId('presence-ask').click();
  await expect.poll(() => page.evaluate(() => window.signStarted)).toBe(true);
  await expect(page.getByTestId('signed-connect-token')).toBeDisabled();
  let other;
  if (interruption === 'navigation') await page.getByTestId('signed-inbox').click();
  if (interruption === 'hide') await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  if (interruption === 'cross-tab stop') {
    other = await context.newPage(); await other.goto('/#/disclosures'); await other.getByTestId('sharing-stop').click();
  }
  await page.evaluate(() => { window.releaseSign(); crypto.subtle.sign = window.originalSign; });
  if (interruption === 'navigation') await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved alerts from Sam');
  else {
    await expect(page.getByTestId('signed-status')).toContainText(interruption === 'hide' ? 'disconnected while hidden' : 'Sharing is stopped');
    await expect(page.getByTestId('signed-token')).toHaveValue('');
    await expect(checks(page)).toHaveCount(0);
  }
  expect(service.messages).toHaveLength(0);
  expect(await page.evaluate(async f => (await (await import('/js/presence-mailbox.js')).listPresence(f.pairId)).length, f)).toBe(0);
  await other?.close();
});

test('two connected pages publish one question and suppress receipts that finish after stop', async ({ page, context }) => {
  const { service } = await setup(page, context); await connect(page);
  const other = await context.newPage(); await other.goto(`/#/p/${pairId}/signed-check`); await connect(other);
  let release; service.pause = () => new Promise(resolve => { release = resolve; });
  await Promise.all([page.getByTestId('presence-ask').click(), other.getByTestId('presence-ask').click()]);
  await expect.poll(() => service.messages.length).toBe(1);
  const stop = await context.newPage(); await stop.goto('/#/disclosures'); await stop.getByTestId('sharing-stop').click();
  release();
  for (const tab of [page, other]) {
    await expect(tab.getByTestId('signed-status')).toContainText('Sharing is stopped');
    await expect(checks(tab)).toHaveCount(0);
  }
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
  await other.close(); await stop.close();
});

test('changed service policy or signing keys block sending and clear old saved checks', async ({ page, context }) => {
  const { f, service } = await setup(page, context); service.publicRead = true;
  await openConnection(page);
  await page.getByTestId('signed-consent').check();
  await page.getByText('Use a short-lived SubEtha token instead', { exact: true }).click();
  await page.getByTestId('signed-token').fill(token); await page.getByTestId('signed-connect-token').click();
  await expect(page.getByTestId('signed-status')).toContainText('private, poll-only');
  await expect(page.getByTestId('presence-ask')).toBeDisabled();
  service.publicRead = false;
  await page.getByTestId('signed-token').fill(token); await page.getByTestId('signed-connect-token').click();
  await expect(page.getByTestId('signed-status')).toContainText('Connected.');
  await incomingQuestion(page, f);
  await expect(checks(page)).toContainText('They ask about money');
  await page.evaluate(async pairId => {
    const s = await import('/js/store.js'), pair = await s.getPair(pairId);
    await s.putPair({ ...pair, presence: { ...pair.presence, binding: crypto.randomUUID() } });
  }, pairId);
  await page.getByTestId('presence-ask').click();
  await expect(checks(page)).toContainText('There are no signed checks');
  expect(service.messages).toHaveLength(0);
});

test('DBA connection pins the saved topic and ten-cent caps, rejects wider grants and sends only on a separate tap', async ({ page, context }) => {
  const { service } = await setup(page, context);
  let grants, widen = true;
  await page.exposeFunction('signedDba', async m => {
    if (m.type === 'connect') {
      grants = m.grants;
      return { audiences: ['subetha.us'], grants: m.grants.map(({ audience: _a, ...g }) =>
        ({ ...g, limits: { spend_usd_per_month: widen ? 1 : g.limits.spend_usd_per_month } })) };
    }
    const url = new URL(m.url), path = url.pathname;
    expect(url.origin).toBe('https://subetha.us'); expect(m.headers).not.toHaveProperty('authorization');
    service.requests.push({ method: m.method, path });
    let value, contentType = 'application/json';
    if (path === '/v1/whoami') value = { handle: 'sender' };
    else if (path.startsWith('/v1/topics/')) value = { name: '@sender/alerts', owner: 'acct_01K00000000000000000000001',
      policy: { public_read: false, allowed_readers: ['acct_01K00000000000000000000000'], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 1000 } };
    else if (m.method === 'POST') { value = { ...JSON.parse(m.body), event: 'message' }; service.messages.push(value); }
    else { contentType = 'application/x-ndjson'; value = service.messages.map(m => JSON.stringify(m)).join('\n'); }
    return { contentType, body: typeof value === 'string' ? value : JSON.stringify(value) };
  });
  await context.route('https://devicebasedauth.org/frame/v1.2/', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>
    addEventListener('message',e=>{
      if(e.source!==parent||e.data.dba!=='frame')return;
      const p=e.ports[0];p.onmessage=async e=>{const m=e.data;
        if(m.type==='hello')p.postMessage({type:'ready',v:1,release:'1.2',embedder:location.ancestorOrigins[0],storage:'persistent'});
        if(m.type==='connect'){const c=await signedDba(m);p.postMessage({type:'connected',...c,expires_at:Math.floor(Date.now()/1000)+3600});}
        if(m.type==='request')try{const r=await signedDba(m);p.postMessage({type:'head',id:m.id,status:200,headers:{'content-type':r.contentType}});p.postMessage({type:'chunk',id:m.id,bytes:new TextEncoder().encode(r.body)});p.postMessage({type:'end',id:m.id});}catch{p.postMessage({type:'error',id:m.id,code:'network_error'});}
      };p.start();
    });</script>` }));
  await openConnection(page);
  await page.getByTestId('signed-consent').check(); await page.getByTestId('signed-connect-dba').click();
  await expect(page.getByTestId('signed-status')).toContainText('DBA connection was not confirmed');
  expect(service.requests).toHaveLength(0); await expect(page.getByTestId('presence-ask')).toBeDisabled();
  widen = false; await page.getByTestId('signed-connect-dba').click();
  await expect(page.getByTestId('signed-status')).toContainText('Connected.');
  expect(grants.every(g => g.limits.spend_usd_per_month === 0.10)).toBe(true);
  expect(grants.filter(g => g.resources).every(g => JSON.stringify(g.resources) === JSON.stringify(['@sender/alerts']))).toBe(true);
  expect(grants.some(g => g.actions.includes('subetha:publish'))).toBe(true);
  expect(service.messages).toHaveLength(0);
  await page.getByTestId('presence-ask').click();
  await expect(checks(page)).toContainText('Your question: stored by SubEtha');
  expect(service.messages).toHaveLength(1);
  expect(service.requests.some(r => r.path.includes('/endpoints'))).toBe(false);
});

test('full alert setup still reads saved signed checks with no connected account', async ({ page, context }) => {
  const { f, service } = await setup(page, context); await incomingQuestion(page, f);
  await page.getByTestId('signed-alert-setup').click();
  await expect(checks(page)).toContainText('They ask about money');
  await expect(page.getByTestId('presence-ask')).toBeDisabled();
  await expect(page.getByTestId('presence-yes')).toBeDisabled();
  expect(service.requests).toHaveLength(0);
});
