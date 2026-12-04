/**
 * Offline circle vouching screens (spec/vouch-v1.md):
 *  - `#/p/<id>/vouch`: show a remote pair's vouch request and accept a vouch code from an in-person pair.
 *  - `#/vouch`: an in-person circle member compares two remote-pairing requests and issues two vouch codes.
 */
import { createVouchToken, encodeVouchRequest, matchVouchRequests, verifyVouchToken } from '../core/vouch.js';
import { qrSvg } from '../qr.js';
import { addHistory, getPair, listPairs, putPair } from '../store.js';
import { back, button, formatDate, go, h, link, mount, note, trustBadge } from '../ui.js';

function copyBlock(text, qrLabel, testid) {
  const area = h('textarea', { readonly: true, rows: '3', testid: `${testid}-text`, class: 'code-text' }, text);
  const status = h('p', { class: 'note', role: 'status' });
  const copy = button('Copy code', async () => {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'Copied.';
    } catch {
      area.select();
      status.textContent = 'Select and copy the text above.';
    }
  }, 'small', `${testid}-copy`);
  return h('div', { class: 'show-code', testid }, qrSvg(text, qrLabel), area, copy, status);
}

/** Remote pair holder: share vouch request and accept a vouch from an in-person pair. */
export async function pairVouchScreen(id) {
  const [pair, localPairs] = await Promise.all([getPair(id), listPairs()]);
  if (!pair) return mount('Not found', back(), h('h1', {}, 'That pair is not on this device'), link('Go to the start', '#/', 'primary'));

  if (pair.trust === 'in-person') {
    return mount('Trust level', back(`#/p/${id}`),
      h('h1', {}, `${pair.name} was already paired in person`),
      h('p', {}, trustBadge(pair.trust)),
      h('p', {}, 'In-person pairing is already the highest trust level. No vouch is needed.'),
      link('Back', `#/p/${id}`, 'primary'));
  }

  const inPersonPairs = localPairs.filter((p) => p.id !== id && p.trust === 'in-person');
  const requestText = encodeVouchRequest({ targetPairId: pair.id, targetRole: pair.role });
  const input = h('textarea', { rows: '3', testid: 'vouch-token-input', class: 'code-text', 'aria-label': 'Paste vouch code from your trusted person' });
  const error = h('p', { class: 'error', role: 'alert', testid: 'vouch-error' });
  const confirmBox = h('div', { testid: 'vouch-confirm-box' });

  const checkToken = async () => {
    error.textContent = '';
    confirmBox.replaceChildren();
    try {
      const { voucherPair, issuedAt } = await verifyVouchToken({
        tokenText: input.value,
        targetPair: pair,
        localPairs,
      });
      confirmBox.replaceChildren(
        h('section', { class: 'sharing-feature' },
          h('h2', { testid: 'vouch-verified-heading' }, `Checked: ${voucherPair.name} vouched for this pairing`),
          h('p', {}, `${voucherPair.name} (paired in person on this phone) confirmed that your pairing with ${pair.name} matches on both sides.`),
          note(`Vouch created ${formatDate(issuedAt * 1000)}. Still meet in person to pair again when you can.`),
          button(`Save vouch from ${voucherPair.name}`, async () => {
            await putPair({
              ...pair,
              trust: 'remote-vouched',
              vouchedBy: { pairId: voucherPair.id, name: voucherPair.name, at: issuedAt * 1000, acceptedAt: Date.now() },
            });
            await addHistory({ pairId: pair.id, kind: 'vouch', result: 'verified', drill: false });
            go(`#/p/${pair.id}`);
          }, 'primary', 'vouch-accept')));
    } catch (e) {
      error.textContent = e.message;
    }
  };

  mount('Ask someone to vouch', back(`#/p/${id}`),
    h('h1', {}, `Have a trusted person vouch for ${pair.name}`),
    h('p', {}, trustBadge(pair.trust, pair.vouchedBy)),
    h('p', {}, `Because you paired with ${pair.name} at a distance, someone you both already paired with in person can check that nobody came between you.`),
    h('h2', {}, '1. Send this vouch request to your trusted person'),
    note(`First check that you are really speaking to that trusted person using your in-person words. ${pair.name} must also send them their own vouch request.`),
    copyBlock(requestText, `Vouch request for ${pair.name}`, 'vouch-request'),
    h('h2', {}, '2. Paste the vouch code they send back'),
    inPersonPairs.length
      ? [
        h('label', {}, 'Vouch code from your trusted person', input),
        button('Check vouch code', checkToken, 'primary', 'vouch-check'),
        error,
        confirmBox,
      ]
      : note('You need at least one person paired in person on this phone before you can accept a vouch.'));
}

/** Circle member (paired in person with both people): verify both requests and issue two vouch codes. */
export async function vouchOthersScreen() {
  const inPerson = (await listPairs()).filter((p) => p.trust === 'in-person');
  if (inPerson.length < 2) {
    return mount('Vouch for a remote pair', back('#/pair'),
      h('h1', {}, 'Vouch for two people pairing at a distance'),
      h('p', {}, 'To vouch for a remote pairing, you must already be paired in person with both people on this phone.'),
      h('p', { class: 'note' }, `You currently have ${inPerson.length} in-person pair${inPerson.length === 1 ? '' : 's'}.`),
      link('Pair with someone in person', '#/pair', 'primary'));
  }

  const options = () => inPerson.map((p) => h('option', { value: p.id }, p.name));
  const firstSelect = h('select', { testid: 'vouch-first-pair', 'aria-label': 'First person' }, ...options());
  const secondSelect = h('select', { testid: 'vouch-second-pair', 'aria-label': 'Second person' }, ...options());
  secondSelect.value = inPerson[1].id;

  const firstInput = h('textarea', { rows: '3', testid: 'vouch-first-request', class: 'code-text', 'aria-label': 'First person vouch request' });
  const secondInput = h('textarea', { rows: '3', testid: 'vouch-second-request', class: 'code-text', 'aria-label': 'Second person vouch request' });
  const error = h('p', { class: 'error', role: 'alert', testid: 'vouch-maker-error' });
  const results = h('div', { testid: 'vouch-maker-results' });

  const issue = async () => {
    error.textContent = '';
    results.replaceChildren();
    const firstPair = inPerson.find((p) => p.id === firstSelect.value);
    const secondPair = inPerson.find((p) => p.id === secondSelect.value);
    if (!firstPair || !secondPair || firstPair.id === secondPair.id) {
      error.textContent = 'Pick two different people you paired with in person.';
      return;
    }
    try {
      const matched = matchVouchRequests(firstInput.value, secondInput.value);
      const issuedAt = Math.floor(Date.now() / 1000);
      const tokenForFirst = await createVouchToken({
        voucherPair: firstPair,
        targetPairId: matched.targetPairId,
        targetRole: matched.firstRole,
        issuedAt,
      });
      const tokenForSecond = await createVouchToken({
        voucherPair: secondPair,
        targetPairId: matched.targetPairId,
        targetRole: matched.secondRole,
        issuedAt,
      });
      results.replaceChildren(
        h('section', { class: 'sharing-feature' },
          h('h2', { testid: 'vouch-issued-heading' }, 'Both requests match — send each person their own code'),
          h('p', {}, 'Their pairing IDs match on both sides. Send each person only their own code below.'),
          h('h3', {}, `Send to ${firstPair.name}`),
          copyBlock(tokenForFirst, `Vouch code for ${firstPair.name}`, 'vouch-out-first'),
          h('h3', {}, `Send to ${secondPair.name}`),
          copyBlock(tokenForSecond, `Vouch code for ${secondPair.name}`, 'vouch-out-second')));
    } catch (e) {
      error.textContent = e.message;
    }
  };

  mount('Vouch for a remote pair', back('#/pair'),
    h('h1', {}, 'Vouch for two people pairing at a distance'),
    h('p', {}, 'Use this when two people you already paired with in person had to pair with each other at a distance.'),
    note('Important: before you vouch, verify that you are really hearing from each person using your in-person words with them. This screen sends nothing over the internet.'),
    h('h2', {}, 'First person'),
    h('label', {}, 'Who is this?', firstSelect),
    h('label', {}, 'Their vouch request code', firstInput),
    h('h2', {}, 'Second person'),
    h('label', {}, 'Who is this?', secondSelect),
    h('label', {}, 'Their vouch request code', secondInput),
    button('Check both requests and make vouch codes', issue, 'primary', 'vouch-make'),
    error,
    results);
}
