import { expect, test } from '@playwright/test';
import { offlineDevice, pairByText, words } from './helpers.js';

async function labelWork(page) {
  await page.getByTestId('go-details').click();
  await page.getByTestId('relation').selectOption('work');
  await page.getByTestId('save-rename').click();
  await expect(page.getByTestId('relation-guide')).toContainText('At work');
}

test('a meeting check gives each colleague a private special question and holds action until all answer', async ({ browser }) => {
  const robin = await offlineDevice(browser, 'Robin');
  const dana = await offlineDevice(browser, 'Dana');
  const lee = await offlineDevice(browser, 'Lee');
  const r = robin.page;
  try {
    await pairByText(r, dana.page);
    await labelWork(r);
    await r.goto(r.url().replace(/#.*/, '#/'));
    await pairByText(r, lee.page);
    await labelWork(r);
    await r.goto(r.url().replace(/#.*/, '#/'));

    await r.getByTestId('meeting-go').click();
    await expect(r.getByTestId('meeting-title')).toHaveText('Check people in a meeting');
    await r.getByTestId('meeting-next').click();
    await expect(r.getByTestId('meeting-error')).toHaveText('Tick at least one person.');
    await r.getByTestId('meeting-pick-Dana').check();
    await r.getByTestId('meeting-pick-Lee').check();
    await r.getByTestId('meeting-next').click();
    await r.getByTestId('meeting-kind-money').click();
    await expect(r.getByTestId('meeting-summary-title')).toHaveText('Not finished');
    await expect(r.getByTestId('meeting-summary')).toContainText('Still to check: Dana and Lee.');

    // Dana gets her two words by direct message and answers on her own phone.
    const d = dana.page;
    await d.getByTestId('go-answer').click();
    for (const [i, w] of (await words(r, 'meeting-challenge-0')).entries()) await d.getByTestId(`challenge-${i}`).fill(w);
    await d.getByTestId('challenge-next').click();
    await expect(d.getByTestId('request-kind')).toHaveText('MONEY');
    await d.getByTestId('asked-yes').click();
    expect(await words(d, 'response-words')).toEqual(await words(r, 'meeting-expected-0'));
    await r.getByTestId('meeting-same-0').click();
    await expect(r.getByTestId('meeting-status-0')).toHaveText('Same words');
    await expect(r.getByTestId('meeting-same-0')).toHaveCount(0);
    await expect(r.getByTestId('meeting-summary')).toContainText('Still to check: Lee.');

    // The "Lee" in the meeting cannot answer; the real Lee's phone was never asked.
    await r.getByTestId('meeting-unanswered-1').click();
    await expect(r.getByTestId('meeting-summary-title')).toHaveText('Do not act on this meeting yet');
    await expect(r.getByTestId('meeting-summary')).toContainText('Call Lee on a number you already had');
    await expect(r.getByTestId('meeting-slow-down')).toBeVisible();

    await r.goto(r.url().replace(/#.*/, '#/'));
    await r.getByTestId('pair-Lee').click();
    await r.getByTestId('go-details').click();
    await expect(r.getByTestId('history')).toContainText('request (money), unanswered');
  } finally {
    await robin.context.close();
    await dana.context.close();
    await lee.context.close();
  }
});
