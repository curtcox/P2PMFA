import { expect, test } from '@playwright/test';
import { offlineDevice, pairByText, words } from './helpers.js';

test('a customer and banker label their pair, see role advice, and their codes still match', async ({ browser }) => {
  const customer = await offlineDevice(browser, 'Pat');
  const banker = await offlineDevice(browser, 'Ms Ortiz');
  const c = customer.page;
  const b = banker.page;
  try {
    await pairByText(c, b);
    await expect(c.getByTestId('pair-title')).toHaveText('Ms Ortiz');
    await expect(c.getByTestId('relation-guide')).toHaveCount(0);

    await c.getByTestId('go-details').click();
    await c.getByTestId('relation').selectOption('advisor');
    await c.getByTestId('save-rename').click();
    await expect(c.getByTestId('relation-guide')).toContainText('move money to keep it safe');

    await b.getByTestId('go-details').click();
    await b.getByTestId('relation').selectOption('customer');
    await b.getByTestId('rename').fill('Pat Lee');
    await b.getByTestId('save-rename').click();
    await expect(b.getByTestId('pair-title')).toHaveText('Pat Lee');
    await expect(b.getByTestId('relation-guide')).toContainText('you prove first');

    // The banker made contact, so the banker shows words and the customer checks them.
    await b.getByTestId('go-mine').click();
    await c.getByTestId('go-check').click();
    expect(await words(c, 'expected-words')).toEqual(await words(b, 'my-words'));

    await c.goto('/#/');
    await expect(c.getByTestId('pair-Ms Ortiz').getByTestId('relation-badge')).toHaveText('Banker or advisor');
    await c.getByTestId('pair-Ms Ortiz').click();
    await c.getByTestId('go-details').click();
    await expect(c.getByTestId('relation')).toHaveValue('advisor');
    await c.getByTestId('relation').selectOption('work');
    await c.getByTestId('save-rename').click();
    await c.getByTestId('relation-action').click();
    await expect(c.getByTestId('pc-title')).toHaveText('Payment change check');
  } finally {
    await customer.context.close();
    await banker.context.close();
  }
});
