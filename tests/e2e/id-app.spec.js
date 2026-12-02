import { expect, test } from '@playwright/test';
import { offlineDevice, pairByText, words } from './helpers.js';

test('two offline devices pair and verify each other both ways (Phase 1 exit)', async ({ browser }) => {
  const alice = await offlineDevice(browser, 'Alice');
  const bob = await offlineDevice(browser, 'Bob');
  const a = alice.page;
  const b = bob.page;
  await pairByText(a, b);
  await expect(a.getByTestId('pair-title')).toHaveText('Bob');
  await expect(b.getByTestId('pair-title')).toHaveText('Alice');
  await expect(a.getByTestId('trust')).toHaveText(/at a distance/);

  // Bob called Alice: Bob reads his words, Alice checks them.
  await a.getByTestId('go-check').click();
  await b.getByTestId('go-mine').click();
  expect(await words(b, 'my-words')).toEqual(await words(a, 'expected-words'));
  await a.getByTestId('same').click();
  await expect(a.getByTestId('verified')).toBeVisible();

  // Alice called Bob: the other direction, with different words.
  await a.getByTestId('done').click();
  await b.getByTestId('back').click();
  await b.getByTestId('go-check').click();
  await a.getByTestId('go-mine').click();
  const aliceWords = await words(a, 'my-words');
  expect(aliceWords).toEqual(await words(b, 'expected-words'));
  await b.getByTestId('back').click();
  await b.getByTestId('go-mine').click();
  expect(await words(b, 'my-words')).not.toEqual(aliceWords);

  // Typed words that are wrong lead to the calm slow-down screen.
  await a.getByTestId('back').click();
  await a.getByTestId('go-check').click();
  await a.locator('summary', { hasText: 'Type what they said' }).click();
  for (const [i, w] of ['apple', 'apple', 'apple'].entries()) await a.getByTestId(`heard-${i}`).fill(w);
  await a.getByTestId('check-typed').click();
  await expect(a.getByTestId('slow-down')).toBeVisible();
});

test('request-bound question shows the prover what is being checked, and exposes a relay', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Grandma')).page;
  const b = (await offlineDevice(browser, 'Sam')).page;
  await pairByText(a, b);

  // Grandma checks a money request; the real Sam asked for money, so he answers.
  await a.getByTestId('go-ask').click();
  await a.getByTestId('kind-money').click();
  const challenge = await words(a, 'challenge-words');
  expect(challenge).toHaveLength(2);
  await b.getByTestId('go-answer').click();
  for (const [i, w] of challenge.entries()) await b.getByTestId(`challenge-${i}`).fill(w);
  await b.getByTestId('challenge-next').click();
  await expect(b.getByTestId('request-kind')).toHaveText('MONEY');
  await b.getByTestId('asked-yes').click();
  expect(await words(b, 'response-words')).toEqual(await words(a, 'expected-response'));
  await a.getByTestId('same').click();
  await expect(a.getByTestId('verified')).toBeVisible();

  // Relay: a scammer posing as Sam relays Grandma's new challenge to the real Sam.
  await a.getByTestId('done').click();
  await a.getByTestId('go-ask').click();
  await a.getByTestId('kind-money').click();
  const relayed = await words(a, 'challenge-words');
  await b.getByTestId('done').click();
  await b.getByTestId('go-answer').click();
  for (const [i, w] of relayed.entries()) await b.getByTestId(`challenge-${i}`).fill(w);
  await b.getByTestId('challenge-next').click();
  await expect(b.getByTestId('request-kind')).toHaveText('MONEY');
  await b.getByTestId('asked-no').click();
  await expect(b.getByTestId('not-me')).toBeVisible();
  await a.getByTestId('unanswered').click();
  await expect(a.getByTestId('slow-down')).toBeVisible();
});

test('practice checks are marked and recorded', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Ann')).page;
  const b = (await offlineDevice(browser, 'Ben')).page;
  await pairByText(a, b);
  await a.getByTestId('drill-check').click();
  await expect(a.getByTestId('practice')).toBeVisible();
  await b.getByTestId('go-mine').click();
  expect(await words(b, 'my-words')).toEqual(await words(a, 'expected-words'));
  await a.getByTestId('same').click();
  await expect(a.getByTestId('verified')).toHaveText(/Practice done/);
  await a.getByTestId('done').click();
  await expect(a.getByText(/Last practice:/)).toBeVisible();
  await a.getByTestId('go-details').click();
  await expect(a.getByTestId('history')).toContainText('practice code, verified');
});

test('refreshing codes together keeps both sides in step', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Ann')).page;
  const b = (await offlineDevice(browser, 'Ben')).page;
  await pairByText(a, b);
  await b.getByTestId('go-mine').click();
  const before = await words(b, 'my-words');
  await b.getByTestId('back').click();
  for (const p of [a, b]) {
    await p.getByTestId('go-details').click();
    await p.getByTestId('go-refresh').click();
  }
  expect(await words(a, 'refresh-words')).toEqual(await words(b, 'refresh-words'));
  await a.getByTestId('refresh-match').click();
  await b.getByTestId('refresh-match').click();
  await a.getByTestId('go-check').click();
  await b.getByTestId('go-mine').click();
  const after = await words(b, 'my-words');
  expect(after).not.toEqual(before);
  expect(after).toEqual(await words(a, 'expected-words'));
});

test('a damaged or out-of-order pairing code is refused with a plain message', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Ann')).page;
  await a.getByTestId('pair-new').click();
  await a.getByTestId('pair-join').click();
  await a.getByTestId('m1-use-text').click();
  await a.getByTestId('m1-paste').fill('hello there');
  await a.getByTestId('m1-submit').click();
  await expect(a.getByTestId('m1-error')).toHaveText(/not a P2PMFA pairing code/);
});
