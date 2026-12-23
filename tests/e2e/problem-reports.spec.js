import { expect, test } from '@playwright/test';
import { pairByText } from './helpers.js';
import { reportDialog, reportOffer, reportsRelay, sendShownReport } from './reports-helpers.js';

// The configuration is replaced for each test, so it must not come from the offline cache.
test.use({ serviceWorkers: 'block' });

const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('p2pmfa-kept-reports-v1') || '[]'));
const crash = (page, message) => page.evaluate((text) => { setTimeout(() => { throw new TypeError(text); }); }, message);

test('a copy with no topic, or one for another address, has no button and offers nothing', async ({ browser }) => {
  for (const origin of [null, 'https://app.p2pmfa.org']) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const relay = origin && await reportsRelay(context, { origin });
    const page = await context.newPage();
    await page.goto('/#/about');
    await expect(page.getByRole('heading', { name: 'About this app' })).toBeVisible();
    const crashed = page.waitForEvent('pageerror');
    await crash(page, 'Invented');
    await crashed;
    await expect(page.getByTestId('report-problem')).toHaveCount(0);
    await expect(page.getByTestId('about-report')).toHaveCount(0);
    await expect(reportOffer(page)).toHaveCount(0);
    if (relay) expect(relay.requests).toEqual([]);
    await context.close();
  }
});

test('a report works with no account or name, and sends nothing before Send', async ({ context, page }) => {
  const relay = await reportsRelay(context);
  await page.goto('/#/red-flags');
  await page.getByTestId('report-problem').click();
  const dialog = reportDialog(page);
  await dialog.locator('textarea').fill('The list was empty. password=hunter2-planted');
  await expect(dialog.locator('pre')).toContainText('The list was empty.');
  await expect(dialog.locator('pre')).not.toContainText('hunter2');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(relay.requests).toEqual([]);
  await page.goto('/#/about');
  await page.getByTestId('about-report').click();
  expect(relay.requests).toEqual([]);
  const report = await sendShownReport(page, relay);
  expect(report).toMatchObject({ app: 'P2PMFA', page: '/about', note: '' });
  expect(report.steps).toContainEqual(expect.objectContaining({ what: 'opened a screen', detail: { screen: '/red-flags' } }));
  expect(relay.requests).toEqual(['https://subetha.us/v1/reports']);
  expect(relay.reports[0].headers).not.toHaveProperty('authorization');
  expect(relay.reports[0].headers).not.toHaveProperty('cookie');
  await page.goto('/#/disclosures');
  await expect(page.getByTestId('sharing-problem-reports')).toContainText('Only when you press Send');
  await expect(page.getByTestId('sharing-history')).toContainText('Problem reports');
  await expect(page.getByTestId('sharing-history')).toContainText('The service action completed');
});

test('names, keys, circles and who verified whom never enter a report', async ({ browser }) => {
  const contexts = await Promise.all([0, 1].map(() => browser.newContext({ serviceWorkers: 'block' })));
  const relay = await reportsRelay(contexts[0]);
  const [a, b] = await Promise.all(contexts.map((context) => context.newPage()));
  for (const [page, name] of [[a, 'Quillon'], [b, 'Zephyrine']]) {
    await page.goto('/');
    await page.getByTestId('my-name').fill(name);
    await page.getByTestId('save-name').click();
  }
  const confirmed = await pairByText(a, b);
  const planted = await a.evaluate(async () => {
    const { listPairs, putPair, setSetting } = await import('/js/store.js');
    const [pair] = await listPairs();
    await putPair({ ...pair, id: 'c0ffee'.repeat(5) + 'ab', name: 'Marguerite', trust: 'remote-vouched', vouchedBy: { name: pair.name } });
    await setSetting('responseNotes', { entries: [{ text: 'Typed planted note' }] });
    return { id: pair.id, name: pair.name };
  });
  for (const path of ['', '/check', '/vouch', '/alerts', '/presence-setup', '/inbox', '/callback', '/receive', '/signed-check']) {
    await a.goto(`/#/p/${planted.id}${path}`);
    await expect(a.locator('#main h1')).toBeVisible();
  }
  await a.goto(`/#/p/${planted.id}/vouch`);
  await a.goto('/#/account-circle');
  await expect(a.locator('#main h1')).toBeVisible();
  const key = Buffer.from('planted secret key material 0123').toString('base64url');
  await crash(a, `${planted.name} verified Marguerite in circle Lanternfolk with key ${key} ${planted.id} ${confirmed.join(' ')}`);
  await a.evaluate((text) => { void Promise.reject(Object.assign(new Error(text), { name: text })); }, `Quillon vouched for ${planted.name}`);
  await expect(reportOffer(a).getByRole('button', { name: 'Not now' })).toBeVisible();
  expect(relay.requests).toEqual([]);
  await reportOffer(a).getByRole('button', { name: 'Report it…' }).click();
  const report = await sendShownReport(a, relay), text = JSON.stringify(report);
  expect(report.errors.map((error) => error.name)).toEqual(['TypeError', 'Error']);
  expect(report.steps.map((step) => step.detail?.screen)).toContain('/p/:pair/vouch');
  for (const secret of ['Quillon', 'Zephyrine', planted.name, 'Marguerite', 'Lanternfolk', planted.id, 'c0ffee', key, confirmed.join(' '), 'Typed planted']) {
    expect(text.toLowerCase(), secret).not.toContain(secret.toLowerCase());
  }
  for (const context of contexts) await context.close();
});

test('a report made offline waits, and is sent only after the person agrees again online', async ({ context, page }) => {
  const relay = await reportsRelay(context);
  await page.goto('/#/slow-down');
  await expect(page.getByTestId('report-problem')).toBeVisible();
  await context.setOffline(true);
  await page.getByTestId('report-problem').click();
  const dialog = reportDialog(page);
  await dialog.locator('textarea').fill('The button did nothing.');
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByRole('status')).toContainText('nothing was sent. The report is kept on this device');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('report-kept')).toContainText('You are offline');
  await expect(page.getByTestId('report-kept-open')).toHaveCount(0);
  const [{ id, text }] = await kept(page);

  await context.setOffline(false);
  await expect(page.getByTestId('report-kept-open')).toBeVisible();
  await page.reload();
  await page.getByTestId('report-kept-open').click();
  expect(await dialog.locator('pre').textContent()).toBe(text);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(relay.requests).toEqual([]);
  await page.getByTestId('report-kept-open').click();
  await dialog.locator('textarea').fill('It works now.');
  const sent = await sendShownReport(page, relay);
  expect(sent).toMatchObject({ id, note: 'The button did nothing.\nIt works now.', page: '/slow-down' });
  await expect(page.getByTestId('report-kept')).toHaveCount(0);
  expect(await kept(page)).toEqual([]);
});

test('a lost answer keeps the report, and a second try is not a second report', async ({ context, page }) => {
  const relay = await reportsRelay(context);
  await page.goto('/#/about');
  relay.reply = 'lost';
  await page.getByTestId('about-report').click();
  const dialog = reportDialog(page);
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByRole('status')).toContainText('we cannot tell if it arrived');
  await page.reload();
  relay.reply = 'taken';
  await page.getByTestId('report-kept-open').click();
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByRole('status')).toContainText('already arrived');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('report-kept')).toHaveCount(0);
  expect(relay.reports).toHaveLength(1);
});

test('a waiting report can be deleted, by itself or with everything else', async ({ context, page }) => {
  await reportsRelay(context);
  await page.goto('/#/about');
  const wait = async () => {
    await context.setOffline(true);
    await page.getByTestId('report-problem').click();
    await reportDialog(page).getByRole('button', { name: 'Send report' }).click();
    await reportDialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('report-kept')).toBeVisible();
  };
  await wait();
  await page.getByTestId('report-kept-delete').click();
  await expect(page.getByTestId('report-kept')).toHaveCount(0);
  await wait();
  await context.setOffline(false);
  await page.getByTestId('wipe').click();
  await page.getByTestId('wipe').click();
  await expect(page.getByTestId('my-name')).toBeVisible();
  await expect(page.getByTestId('report-kept')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((name) => name.includes('report')))).toEqual([]);
});

test('a locked app shows no waiting report and closes an open one', async ({ context, page }) => {
  await reportsRelay(context);
  await page.goto('/#/about');
  await page.evaluate(() => localStorage.setItem('p2pmfa-kept-reports-v1', JSON.stringify([{ id: 'R-7K2M9QX4TB1C', text: '{"note":"Private words"}', at: Date.now() }])));
  await page.evaluate(async () => (await import('/js/problem-reports.js')).lockReports(false));
  await page.getByTestId('report-kept-open').click();
  await expect(reportDialog(page).locator('pre')).toContainText('Private words');
  await page.evaluate(async () => (await import('/js/problem-reports.js')).lockReports(true));
  await expect(reportDialog(page)).toHaveCount(0);
  await expect(page.getByTestId('report-kept')).toHaveCount(0);
  await expect(page.getByTestId('report-problem')).toBeVisible();
});
