import { expect, test } from '@playwright/test';

test('a screen still opening for an old address never draws over a newer one', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => (await import('/js/store.js')).setSetting('myName', 'Test'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hello, Test' })).toBeVisible();
  // Leave each slower screen the moment the app starts opening it.
  for (const slow of ['#/limits', '#/about', '#/grid', '#/']) {
    const shown = await page.evaluate(async first => {
      location.hash = '#/evidence';
      await new Promise(resolve => setTimeout(resolve, 300));
      await new Promise(resolve => {
        window.addEventListener('hashchange', () => { location.hash = '#/red-flags'; resolve(); }, { once: true });
        location.hash = first;
      });
      await new Promise(resolve => setTimeout(resolve, 500));
      return { hash: location.hash, title: document.title };
    }, slow);
    expect(shown, slow).toEqual({ hash: '#/red-flags', title: expect.stringContaining('Check a suspicious message') });
  }
});
