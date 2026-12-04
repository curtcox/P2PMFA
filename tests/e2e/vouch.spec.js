import { expect, test } from '@playwright/test';
import { offlineDevice, pairByText } from './helpers.js';

async function markInPerson(page, peerName) {
  await page.evaluate(async (name) => {
    const { listPairs, putPair } = await import('/js/store.js');
    const pair = (await listPairs()).find((p) => p.name === name);
    if (!pair) throw new Error(`Pair ${name} not found`);
    await putPair({ ...pair, trust: 'in-person' });
  }, peerName);
}

test('offline circle member vouches for a remote pair and catches MITM mismatches', async ({ browser }) => {
  const alice = await offlineDevice(browser, 'Alice');
  const bob = await offlineDevice(browser, 'Bob');
  const carol = await offlineDevice(browser, 'Carol');

  try {
    // Carol is paired in person with both Alice and Bob.
    await pairByText(carol.page, alice.page);
    await markInPerson(carol.page, 'Alice');
    await markInPerson(alice.page, 'Carol');

    await carol.page.locator('a[href="#/"]').first().click();
    await bob.page.locator('a[href="#/"]').first().click();
    await pairByText(carol.page, bob.page);
    await markInPerson(carol.page, 'Bob');
    await markInPerson(bob.page, 'Carol');

    // Alice and Bob pair remotely (lower trust).
    await alice.page.locator('a[href="#/"]').first().click();
    await bob.page.locator('a[href="#/"]').first().click();
    await pairByText(alice.page, bob.page);
    await expect(alice.page.getByTestId('trust')).toHaveText(/at a distance \(lower trust\)/i);
    await expect(bob.page.getByTestId('trust')).toHaveText(/at a distance \(lower trust\)/i);

    // Alice and Bob each copy their vouch request from their remote pair.
    await alice.page.getByTestId('go-vouch').click();
    const reqAlice = await alice.page.getByTestId('vouch-request-text').inputValue();
    await bob.page.getByTestId('go-vouch').click();
    const reqBob = await bob.page.getByTestId('vouch-request-text').inputValue();

    // Carol opens the vouching screen.
    await carol.page.locator('a[href="#/"]').first().click();
    await carol.page.getByTestId('pair-new').click();
    await carol.page.getByTestId('pair-vouch').click();
    await expect(carol.page.getByRole('heading', { name: /Vouch for two people/i })).toBeVisible();

    const aliceVal = await carol.page.getByTestId('vouch-first-pair').locator('option', { hasText: 'Alice' }).getAttribute('value');
    const bobVal = await carol.page.getByTestId('vouch-second-pair').locator('option', { hasText: 'Bob' }).getAttribute('value');
    await carol.page.getByTestId('vouch-first-pair').selectOption(aliceVal);
    await carol.page.getByTestId('vouch-second-pair').selectOption(bobVal);

    // MITM mismatch test: same role / different target pair ID must fail closed.
    await carol.page.getByTestId('vouch-first-request').fill(reqAlice);
    await carol.page.getByTestId('vouch-second-request').fill(reqAlice);
    await carol.page.getByTestId('vouch-make').click();
    await expect(carol.page.getByTestId('vouch-maker-error')).toContainText(/same side/i);

    const fakeReq = `P2PMFAV1.${Buffer.from(JSON.stringify({
      t: 'vr',
      pid: Buffer.alloc(16, 0xee).toString('base64url'),
      r: 'b',
    })).toString('base64url')}`;
    await carol.page.getByTestId('vouch-second-request').fill(fakeReq);
    await carol.page.getByTestId('vouch-make').click();
    await expect(carol.page.getByTestId('vouch-maker-error')).toContainText(/do NOT match/i);

    // Real matching requests succeed and produce two separate vouch tokens.
    await carol.page.getByTestId('vouch-second-request').fill(reqBob);
    await carol.page.getByTestId('vouch-make').click();
    await expect(carol.page.getByTestId('vouch-issued-heading')).toBeVisible();
    const tokenForAlice = await carol.page.getByTestId('vouch-out-first-text').inputValue();
    const tokenForBob = await carol.page.getByTestId('vouch-out-second-text').inputValue();

    // Bob cannot use Alice's vouch token.
    await bob.page.getByTestId('vouch-token-input').fill(tokenForAlice);
    await bob.page.getByTestId('vouch-check').click();
    await expect(bob.page.getByTestId('vouch-error')).toContainText(/different pairing or person/i);

    // Alice verifies and accepts Carol's vouch for Bob.
    await alice.page.getByTestId('vouch-token-input').fill(tokenForAlice);
    await alice.page.getByTestId('vouch-check').click();
    await expect(alice.page.getByTestId('vouch-verified-heading')).toContainText('Carol');
    await alice.page.getByTestId('vouch-accept').click();
    await expect(alice.page.getByTestId('trust')).toHaveText(/vouched by Carol/i);

    // Bob verifies and accepts Carol's vouch for Alice.
    await bob.page.getByTestId('vouch-token-input').fill(tokenForBob);
    await bob.page.getByTestId('vouch-check').click();
    await expect(bob.page.getByTestId('vouch-verified-heading')).toContainText('Carol');
    await bob.page.getByTestId('vouch-accept').click();
    await expect(bob.page.getByTestId('trust')).toHaveText(/vouched by Carol/i);

    // Offline reload preserves remote-vouched trust level on home and pair pages.
    if (browser.browserType().name() !== 'webkit') {
      await alice.page.locator('a[href="#/"]').first().click();
      await alice.page.reload();
      await expect(alice.page.getByTestId('pair-Bob')).toContainText(/vouched by Carol/i);
    }
  } finally {
    await alice.context.close();
    await bob.context.close();
    await carol.context.close();
  }
});
