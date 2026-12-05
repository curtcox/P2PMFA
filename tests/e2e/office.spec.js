import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { offlineDevice, pairByText, words } from './helpers.js';

test('an office device names its staff, proves first, refuses an unknown request and keeps a log', async ({ browser }) => {
  const office = await offlineDevice(browser, 'Riverside Bank');
  const customer = await offlineDevice(browser, 'Pat');
  const o = office.page;
  const c = customer.page;
  const requests = [];
  o.on('request', (r) => requests.push(r.url()));
  try {
    await o.getByTestId('office-go').click();
    await expect(o.getByTestId('office-log-empty')).toHaveCount(0);
    await o.getByTestId('office-save').click();
    await expect(o.getByTestId('office-error')).toHaveText('Type the name customers know your office by.');
    await o.getByTestId('office-name').fill('Riverside Bank, Main Street');
    await o.getByTestId('office-save').click();
    await expect(o.getByTestId('office-on')).toContainText('Riverside Bank, Main Street');
    await expect(o.getByTestId('office-log-empty')).toBeVisible();
    await o.goto('/#/');
    await expect(o.getByTestId('office-banner')).toContainText('Office device for Riverside Bank, Main Street');

    await pairByText(o, c);
    await c.getByTestId('go-details').click();
    await c.getByTestId('relation').selectOption('institution');
    await c.getByTestId('save-rename').click();
    await expect(c.getByTestId('relation-guide')).toContainText('Anyone who really works at Riverside Bank');

    // The office called, so the office proves first, and names who is reading.
    await o.getByTestId('go-mine').click();
    await expect(o.getByTestId('staff-title')).toBeVisible();
    await o.getByTestId('staff-save').click();
    await expect(o.getByTestId('staff-error')).toHaveText('Type your name first.');
    await o.getByTestId('staff-name').fill('Jo Park');
    await o.getByTestId('staff-save').click();
    await c.getByTestId('go-check').click();
    expect(await words(c, 'expected-words')).toEqual(await words(o, 'my-words'));
    await c.getByTestId('same').click();
    await expect(c.getByTestId('verified')).toBeVisible();

    // A caller asks Pat for money in the bank's name. Pat checks; nobody at the office asked.
    await c.goto(c.url().replace(/#.*/, '#/'));
    await c.getByTestId('pair-Riverside Bank').click();
    await c.getByTestId('go-ask').click();
    await c.getByTestId('kind-money').click();
    const challenge = await words(c, 'challenge-words');
    await o.getByTestId('back').click();
    await expect(o.getByTestId('staff-line')).toContainText('Using it: Jo Park');
    await o.getByTestId('go-answer').click();
    for (const [i, w] of challenge.entries()) await o.getByTestId(`challenge-${i}`).fill(w);
    await o.getByTestId('challenge-next').click();
    await expect(o.getByTestId('request-kind')).toHaveText('MONEY');
    await expect(o.getByTestId('request-question')).toHaveText('Did someone at Riverside Bank, Main Street contact Pat about money today?');
    await o.getByTestId('asked-no').click();
    await expect(o.getByTestId('office-not-me')).toContainText('number in their file');
    await expect(o.getByTestId('response-words')).toHaveCount(0);
    await c.getByTestId('unanswered').click();
    await expect(c.getByTestId('slow-down')).toBeVisible();

    // Another staff member must give their own name.
    await o.goto(o.url().replace(/#.*/, '#/'));
    await o.getByTestId('pair-Pat').click();
    await o.getByTestId('staff-change').click();
    await o.getByTestId('go-mine').click();
    await o.getByTestId('staff-name').fill('Ali Shah');
    await o.getByTestId('staff-save').click();
    await expect(o.getByTestId('my-words')).toBeVisible();

    await o.goto(o.url().replace(/#.*/, '#/office'));
    const log = o.getByTestId('office-log');
    await expect(log).toContainText('Pat, Ali Shah, read our words to them');
    await expect(log).toContainText('Pat, Jo Park, answered their special question (money), we did not ask: no words read');
    await expect(log).toContainText('Pat, Jo Park, read our words to them');
    await o.getByTestId('office-log-copy').click();
    const [download] = await Promise.all([o.waitForEvent('download'), o.getByTestId('office-log-download').click()]);
    const text = await readFile(await download.path(), 'utf8');
    expect(text).toMatch(/^Office log for Riverside Bank, Main Street\n/);
    expect(text).toContain('| Pat | Jo Park | answered their special question (money): we did not ask: no words read');

    await o.getByTestId('office-off').click();
    await expect(o.getByTestId('office-log')).toHaveCount(0);
    await o.goto(o.url().replace(/#.*/, '#/'));
    await o.getByTestId('pair-Pat').click();
    await o.getByTestId('go-mine').click();
    await expect(o.getByTestId('my-words')).toBeVisible();
    expect(requests.filter((u) => !u.startsWith('http://localhost') && !u.startsWith('blob:'))).toEqual([]);
  } finally {
    await office.context.close();
    await customer.context.close();
  }
});
