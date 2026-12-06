import { expect, test } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vectors from '../../spec/link-check-vectors.json' with { type: 'json' };
import { offlineDevice, pairByText, reloadOffline, words } from './helpers.js';

const cid = vectors.vectors[0].cid, changedCid = vectors.vectors[4].cid;
const navigate = (page, hash) => page.evaluate(value => { location.hash = value; }, hash);
async function paired(browser) {
  const a = await offlineDevice(browser, 'Ann'), b = await offlineDevice(browser, 'Ben');
  await pairByText(a.page, b.page);
  await expect(a.page.getByTestId('pair-title')).toHaveText('Ben');
  await expect(b.page.getByTestId('pair-title')).toHaveText('Ann');
  return { a, b };
}
async function start(a, value = cid) {
  await navigate(a, `#/check?cid=${value}`);
  await expect(a.getByTestId('link-pair')).toHaveValue('');
  await expect(a.getByTestId('link-expected')).toHaveCount(0);
  await a.getByTestId('link-pair').selectOption({ label: 'Ben' });
  await a.getByTestId('link-start').click();
  return words(a, 'link-challenge');
}
async function review(b, challenge, value = cid) {
  await b.getByTestId('go-answer-link').click();
  await expect(b.getByTestId('link-response')).toHaveCount(0);
  await b.getByTestId('link-cid-input').fill(value);
  for (const [i, word] of challenge.entries()) await b.getByTestId(`link-word-${i}`).fill(word);
  await b.getByTestId('link-review').click();
  await expect(b.getByTestId('link-kind')).toHaveText('A SHARED LINK OR DOCUMENT');
  await expect(b.getByTestId('link-cid')).toHaveText(value);
  await expect(b.getByTestId('link-response')).toHaveCount(0);
}

test('an inbound document link needs no account, selects nobody and never requests secret words', async ({ browser }) => {
  const context = await browser.newContext(), page = await context.newPage();
  await page.goto(`/#/check?cid=${cid}`);
  await expect(page.getByRole('heading', { name: 'Check who sent a shared link or document' })).toBeVisible();
  await expect(page.getByTestId('my-name')).toHaveCount(0);
  await expect(page.getByTestId('link-cid-input')).toHaveValue(cid);
  await expect(page.getByTestId('link-pair')).toHaveValue('');
  await expect(page.locator('.words, .word-input')).toHaveCount(0);
  await expect(page.getByText('You have not paired with anyone yet.', { exact: false })).toBeVisible();
  await page.getByTestId('link-start').click();
  await expect(page.getByTestId('link-error')).toContainText('Choose someone');
  for (const value of [`#/check?cid=${cid}&pair=Ben`, '#/check?cid=%3Cimg%20src%3Dx%3E', `#/check?cid=${cid}&cid=${changedCid}`, '#/check?' + 'x'.repeat(600)]) {
    await navigate(page, value);
    await expect(page.getByRole('heading', { name: 'This document-check link could not be used' })).toBeVisible();
    await expect(page.locator('.words, .word-input, img')).toHaveCount(0);
  }
  await navigate(page, '#/check');
  await expect(page.getByTestId('link-cid-input')).toHaveValue('');
  await context.close();
});

test('shared-document responses match in browser WebCrypto without a provider or saved pair', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Ann');
  const responses = await page.evaluate(async input => {
    const { fromHex } = await import('/js/core/bytes.js');
    const { importSecret, directionKey } = await import('/js/core/protocol.js');
    const { linkResponseWords } = await import('/js/core/link-check.js');
    const secret = await importSecret(fromHex(input.secret)), output = [];
    for (const row of input.vectors) output.push(await linkResponseWords(await directionKey(secret, row.direction), fromHex(row.challenge), row.cid));
    return output;
  }, vectors);
  expect(responses).toEqual(vectors.vectors.map(row => row.response));
  await context.close();
});

test('two offline devices bind the full CID, refuse substitution and record no document address', async ({ browser }) => {
  const { a, b } = await paired(browser), requests = [];
  await a.page.setViewportSize({ width: 390, height: 844 });
  a.context.on('request', request => requests.push(request.url())); b.context.on('request', request => requests.push(request.url()));
  const challenge = await start(a.page);
  await a.page.screenshot({ path: join(tmpdir(), `p2pmfa-link-check-${browser.browserType().name()}.png`), fullPage: true });
  const layout = await a.page.evaluate(() => ({ width: innerWidth, actual: document.documentElement.scrollWidth,
    overflowing: [...document.querySelectorAll('main *')].filter(el => el.getBoundingClientRect().right > innerWidth).map(el => ({ tag: el.tagName, text: el.textContent.slice(0, 80) })) }));
  expect(layout.actual, JSON.stringify(layout)).toBeLessThanOrEqual(layout.width);
  await review(b.page, challenge, changedCid);
  await b.page.getByTestId('link-yes').click();
  expect(await words(b.page, 'link-response')).not.toEqual(await words(a.page, 'link-expected'));
  await b.page.getByTestId('link-done').click();
  await review(b.page, challenge);
  await b.page.getByTestId('link-yes').click();
  expect(await words(b.page, 'link-response')).toEqual(await words(a.page, 'link-expected'));
  await a.page.getByTestId('link-same').click();
  await expect(a.page.getByTestId('link-result')).toContainText('words matched for this document');
  await expect(a.page.getByText('It does not mean the document is safe or approve a payment.', { exact: false })).toBeVisible();
  const history = await a.page.evaluate(async () => (await import('/js/store.js')).allHistory());
  expect(history).toContainEqual(expect.objectContaining({ requestKind: 'shared-link', result: 'verified' }));
  expect(JSON.stringify(history)).not.toContain(cid); expect(requests).toEqual([]);
  await reloadOffline(a.page, a.context);
  await expect(a.page.getByTestId('link-pair')).toHaveValue('');
  await expect(a.page.getByTestId('link-expected')).toHaveCount(0);
  await a.context.close(); await b.context.close();
});

test('a declined shared-document check shows no response and leads to calm next steps', async ({ browser }) => {
  const { a, b } = await paired(browser), challenge = await start(a.page);
  await review(b.page, challenge);
  await b.page.getByTestId('link-no').click();
  await expect(b.page.getByTestId('link-not-me')).toBeVisible();
  await expect(b.page.getByTestId('link-response')).toHaveCount(0);
  await a.page.getByTestId('link-unanswered').click();
  await expect(a.page.getByTestId('link-result')).toHaveText('Slow down and use another way');
  await a.context.close(); await b.context.close();
});

test('missing inputs, hiding and navigation cannot expose shared-document words', async ({ browser }) => {
  const { a, b } = await paired(browser);
  await navigate(a.page, '#/check');
  await a.page.getByTestId('link-start').click();
  await expect(a.page.getByTestId('link-error')).toContainText('complete document address');
  const challenge = await start(a.page);
  await b.page.getByTestId('go-answer-link').click();
  await b.page.getByTestId('link-review').click();
  await expect(b.page.getByTestId('link-error')).toContainText('complete document address');
  await b.page.getByTestId('back').click();
  await review(b.page, challenge);
  await b.page.getByTestId('link-yes').click();
  await expect(b.page.getByTestId('link-response')).toBeVisible();
  await b.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(b.page.getByTestId('link-response')).toHaveCount(0);
  await expect(b.page.getByTestId('link-cid')).toHaveCount(0);
  await a.page.evaluate(() => { location.hash = '#/about'; });
  await expect(a.page.getByTestId('link-expected')).toHaveCount(0);
  await a.context.close(); await b.context.close();
});

test('office document responses require staff attribution before showing words', async ({ browser }) => {
  const { a, b } = await paired(browser), challenge = await start(a.page);
  await b.page.evaluate(async () => { const { setSetting } = await import('/js/store.js'); await setSetting('office', { name: 'Our office' }); });
  await b.page.getByTestId('go-answer-link').click();
  await expect(b.page.getByTestId('staff-title')).toBeVisible();
  await expect(b.page.getByTestId('link-response')).toHaveCount(0);
  await b.page.getByTestId('staff-name').fill('Pat'); await b.page.getByTestId('staff-save').click();
  await b.page.getByTestId('link-cid-input').fill(cid);
  for (const [i, word] of challenge.entries()) await b.page.getByTestId(`link-word-${i}`).fill(word);
  await b.page.getByTestId('link-review').click();
  await expect(b.page.getByText('Did anyone at Our office send this exact document to Ann?')).toBeVisible();
  await b.page.getByTestId('link-yes').click();
  await expect(b.page.getByTestId('link-response')).toBeVisible();
  const history = await b.page.evaluate(async () => (await import('/js/store.js')).allHistory());
  expect(history).toContainEqual(expect.objectContaining({ requestKind: 'shared-link', result: 'answered', staff: 'Pat' }));
  await a.context.close(); await b.context.close();
});

for (const stop of ['hide', 'navigate']) test(`a late shared-document response cannot appear after ${stop}`, async ({ browser }) => {
  const { a, b } = await paired(browser), challenge = await start(a.page);
  await review(b.page, challenge);
  await b.page.evaluate(() => {
    const original = crypto.subtle.sign.bind(crypto.subtle);
    crypto.subtle.sign = (...args) => new Promise(resolve => { window.finishLinkResponse = async () => resolve(await original(...args)); });
  });
  await b.page.getByTestId('link-yes').click();
  await expect.poll(() => b.page.evaluate(() => typeof window.finishLinkResponse)).toBe('function');
  await b.page.evaluate(mode => {
    if (mode === 'navigate') location.hash = '#/about';
    else { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); }
  }, stop);
  await b.page.evaluate(() => window.finishLinkResponse());
  await expect(b.page.getByTestId('link-response')).toHaveCount(0);
  const history = await b.page.evaluate(async () => (await import('/js/store.js')).allHistory());
  expect(history.filter(row => row.requestKind === 'shared-link')).toEqual([]);
  await a.context.close(); await b.context.close();
});
