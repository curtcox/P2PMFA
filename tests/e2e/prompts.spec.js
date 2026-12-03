import { expect, test } from '@playwright/test';
import { offlineDevice, pairByText } from './helpers.js';

test('private relationship prompts stay local, are single-use, and never act as a sole gate', async ({ browser }) => {
  const a = await offlineDevice(browser, 'Grandma');
  const b = await offlineDevice(browser, 'Sam');
  try {
    await pairByText(a.page, b.page);
    await a.page.getByTestId('go-prompts').click();

    // Coaching guidance is always shown, even with no saved prompts.
    await expect(a.page.getByText(/never posted on social media/)).toBeVisible();
    await expect(a.page.getByText(/extra check only/i)).toBeVisible();

    // Save two private prompts locally.
    await a.page.getByTestId('prompt-input').fill('What did we forget at the lake cabin?');
    await a.page.getByTestId('prompt-add').click();
    await expect(a.page.getByTestId('suggested-prompt')).toHaveText('What did we forget at the lake cabin?');
    await a.page.getByTestId('prompt-input').fill('What happened to the birthday cake?');
    await a.page.getByTestId('prompt-add').click();
    await expect(a.page.getByTestId('prompt-skip')).toBeVisible();

    // Skip to the second prompt without marking the first used.
    await a.page.getByTestId('prompt-skip').click();
    await expect(a.page.getByTestId('suggested-prompt')).toHaveText('What happened to the birthday cake?');

    // Accept the answer: marks used and reminds user it is only an extra signal.
    await a.page.getByTestId('prompt-right').click();
    await expect(a.page.getByTestId('prompt-result')).toHaveText('Their answer sounded right');
    await expect(a.page.getByText(/extra signal/)).toBeVisible();
    await a.page.getByTestId('done').click();

    // Return to prompts: the used prompt is no longer suggested, and only the unused one remains ready.
    await a.page.getByTestId('go-prompts').click();
    await expect(a.page.getByTestId('suggested-prompt')).toHaveText('What did we forget at the lake cabin?');
    await expect(a.page.getByTestId('prompt-list')).toContainText('(used ');
    await expect(a.page.getByTestId('prompt-list')).toContainText('(ready)');

    // A missed answer leads calmly to another check, never an accusation.
    await a.page.getByTestId('prompt-wrong').click();
    await expect(a.page.getByTestId('prompt-result')).toHaveText('Slow down and use another check');
    await expect(a.page.getByText(/does not prove anything bad/)).toBeVisible();
    await expect(a.page.getByTestId('prompt-to-check')).toBeVisible();
    await expect(a.page.getByTestId('prompt-to-slowdown')).toBeVisible();
  } finally {
    await a.context.close();
    await b.context.close();
  }
});
