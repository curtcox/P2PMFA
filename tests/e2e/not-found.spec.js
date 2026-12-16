import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

const id = 'ab'.repeat(16);

test('an unknown link says so, changes nothing and leads back to the start', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  for (const hash of ['#/nope', '#/limits/9', '#/pair/elsewhere', '#/grid/nope', '#main', '#/check/extra', '#/slow-down?unknown=1']) {
    await page.evaluate(value => { location.hash = value; }, hash);
    await expect(page.getByTestId('not-found'), hash).toHaveText('This link was not recognized');
    await expect(page).toHaveTitle(/^Link not recognized/);
  }
  await expect(page.locator('#main')).not.toContainText('extra');
  await page.getByTestId('not-found-home').click();
  await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  await context.close();
});

test('a link to a pair or sheet this device does not have says so', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  for (const path of ['', '/check', '/mine?drill', '/prompts', '/answer-link', '/vouch', '/presence-setup']) {
    await page.evaluate(value => { location.hash = value; }, `#/p/${id}${path}`);
    await expect(page.getByTestId('not-found'), path).toHaveText('That pair is not on this device');
    await page.evaluate(() => { location.hash = '#/'; });
    await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  }
  await page.evaluate(() => { location.hash = '#/grid/deadbeef'; });
  await expect(page.getByTestId('not-found')).toHaveText('That paper sheet is not on this device');
  await context.close();
});

test('an unknown link is reported before setup, and the start still opens setup', async ({ page }) => {
  await page.goto('/#/nope');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await page.goto('/#/slow-down?unknown=1');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await page.getByTestId('not-found-home').click();
  await expect(page.getByTestId('my-name')).toBeVisible();
});

test('tampered stored 256t practice and encrypted-note CIDs fail closed on read', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  const gate = 'gate_0123456789ABCDEF';
  const result = await page.evaluate(async (gateId) => {
    const { preparePractice, listPractices } = await import('/js/practice-storage.js');
    const { sealEvidence } = await import('/js/evidence.js');
    const { prepareEvidencePublication, listEvidencePublications } = await import('/js/evidence-publish-storage.js');
    const { openDatabase } = await import('/js/store.js');
    const practice = await preparePractice(gateId, 'initial');
    const sealed = await sealEvidence('Invented test note');
    const evidence = await prepareEvidencePublication(sealed.bundle, sealed.keyFile, gateId, 'initial', new AbortController().signal);
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('settings', 'readwrite');
      tx.objectStore('settings').put([{ ...practice, body: `${practice.body}tampered` }], 'practice-publish');
      tx.objectStore('settings').put([{ ...evidence, cid: practice.cid }], 'evidence-publish');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    const check = async fn => { try { await fn(); return 'ok'; } catch (e) { return e.message; } };
    return { practice: await check(listPractices), evidence: await check(listEvidencePublications) };
  }, gate);
  expect(result.practice).toContain('practice bytes changed');
  expect(result.evidence).toContain('encrypted file changed');
  await context.close();
});
