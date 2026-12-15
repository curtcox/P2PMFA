import { expect } from '@playwright/test';
import { fakeDbaFrame } from './dba-frame-helper.js';
import { reminderDefinitions, reminderDefinitionHash } from '../../app/js/providers/cronly-setup.js';

export const pairId = '03'.repeat(16), job = 'p2pmfa-reminder';
export function reminderService() { return { account: 'invented-account', posts: 0, deletes: 0, requests: [], rows: new Map(), lose: false }; }
export async function setupReminders(page, context, service) {
  await page.setViewportSize({ width: 390, height: 844 });
  const template = reminderDefinitions(job);
  const definitionHash = await reminderDefinitionHash(template.job, template.action);
  await fakeDbaFrame(context, 'cronly.org', async ({ method, path, search, headers, body }) => {
    service.requests.push({ method, path, query: search });
    let value;
    if (path === '/api/dba/summary') value = { site: 'cronly.org', account: service.account, status: 'active' };
    else if (path === `/api/jobs/${job}`) value = { name: job, value: { ...template.job, ...(service.unsafe ? { retries: 1 } : {}) } };
    else if (path === `/api/actions/${job}`) value = { name: job, value: template.action };
    else if (method === 'POST') {
      const key = headers['idempotency-key'];
      if (search) value = key && service.rows.has(key) ? { once: service.rows.get(key) }
        : { definition_hash: service.quoteChanged ? 'sha256:changed' : definitionHash, execution_quote_microdollars: 100, quote_microdollars: 100 };
      else {
        service.posts++;
        const row = { id: 'saved_service_receipt', at: Date.parse(body.at), definition_hash: body.definition_hash,
          execution_limit_microdollars: body.execution_limit_microdollars, state: 'scheduled' };
        service.rows.set(key, row); service.input = body.input;
        if (service.pause) await service.pause();
        if (service.lose) { service.lose = false; throw new Error('Invented lost accepted scheduling reply'); }
        value = { once: row, cost_microdollars: 100 };
      }
    } else {
      const row = [...service.rows.values()][0];
      if (method === 'DELETE' && search) value = { quote_microdollars: 100 };
      else {
        if (method === 'DELETE') { service.deletes++; row.state = 'cancelled';
          if (service.loseDelete) { service.loseDelete = false; throw new Error('Invented lost cancellation reply'); }
        }
        value = { once: { ...row, ...(service.changed ? { at: row.at + 1000 } : {}) }, cost_microdollars: 100 };
      }
    }
    return value;
  });
  await page.goto('/');
  await page.evaluate(async pairId => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), o = await import('/js/alert-outbox.js');
    const p = await import('/js/core/protocol.js');
    await s.setSetting('myName', 'Test');
    const secret = await p.importSecret(new Uint8Array(32).fill(7));
    await s.putPair({ id: pairId, name: 'Sam', role: 'a', epoch: 0, trust: 'in-person', secret });
    const handle = await a.createAlertChannel({ pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'a2b' },
      { providerBinding: { topic: '@sender/alerts', actorHandle: 'sender', purpose: 'send', readerAccountId: 'acct_01K00000000000000000000000' } });
    const created = a.alertNow(), row = await o.queueOutgoingAlert(handle, secret,
      { created, expires: created + 600, reason: 'asked-to-wait', practice: true }, { operationId: crypto.randomUUID() });
    const attempt = await o.beginOutgoingAttempt(handle, row.id);
    const receiptId = '01K00000000000000000000000';
    await o.reconcileOutgoingAttempt(handle, row.id, attempt.attempt, { outcome: 'delivered', receiptId });
    await a.verifyAlertChannel(handle, { receiptId });
  }, pairId);
  await page.goto('/#/reminders');
  await expect(page.getByRole('heading', { name: 'Optional PRACTICE reminders', exact: true })).toBeVisible();
}
export async function connectReminders(page) {
  await page.getByTestId('reminder-consent').check(); await page.getByTestId('reminder-trusted').check();
  await page.getByTestId('reminder-connect').click();
  await expect(page.getByTestId('reminder-status')).toContainText('matches the dedicated');
}
export async function quoteReminder(page) {
  const local = await page.evaluate(() => {
    const d = new Date(Date.now() + 120000), two = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
  });
  await page.getByTestId('reminder-at').fill(local);
  await page.getByTestId('reminder-quote').click();
  await expect(page.getByTestId('reminder-status')).toContainText('Prepared and priced');
}
