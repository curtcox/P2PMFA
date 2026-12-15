/** FK1: an explicit local check of one shared document with a user-selected pair. */
import { directionKey, makeChallenge } from '../core/protocol.js';
import { linkResponseWords, validLinkCid } from '../core/link-check.js';
import { fromWords, toWords } from '../core/words.js';
import { parseLinkCheck } from '../link-check-input.js';
import { addHistory, getPair, listPairs } from '../store.js';
import { currentStaff } from '../office.js';
import { getOffice, withStaff } from './office.js';
import { missingPairScreen } from './not-found.js';
import { back, button, h, link, mount, note, onLeave, trustBadge, wordInputs, wordsBlock } from '../ui.js';

const address = cid => h('p', { class: 'note receipt', testid: 'link-cid' }, cid);
const cidInput = value => h('input', { type: 'text', value, maxlength: '94', autocomplete: 'off', spellcheck: 'false', testid: 'link-cid-input' });
const warning = () => note('Nothing is sent or opened here. Call on a number you already had. The person who made contact proves first.');

function view(title, backHash = '#/check') {
  const root = h('section', { class: 'link-check' }), hash = location.hash;
  let active = mount(title, back(backHash), root);
  const live = () => active && !document.hidden && location.hash === hash;
  const draw = (...nodes) => { if (live()) root.replaceChildren(...nodes.filter(Boolean)); };
  const hide = () => {
    if (!document.hidden) return;
    active = false; root.replaceChildren(h('h1', {}, 'This check is closed'), link('Start again', backHash));
  };
  document.addEventListener('visibilitychange', hide);
  onLeave(() => { active = false; root.replaceChildren(); document.removeEventListener('visibilitychange', hide); });
  hide();
  return { draw, live };
}

async function history(pair, result, office) {
  await addHistory({ pairId: pair.id, kind: 'request', requestKind: 'shared-link', result, drill: false,
    ...(office ? { staff: currentStaff() } : {}) });
}

export async function linkCheckScreen() {
  let cid;
  try { cid = parseLinkCheck(location.hash); }
  catch (error) { return mount('Document check', back(), h('h1', {}, 'This document-check link could not be used'), note(error.message)); }
  const requestedHash = location.hash, [pairs, office] = await Promise.all([listPairs(), getOffice()]);
  if (location.hash !== requestedHash) return;
  const v = view('Check a shared document', '#/');
  const input = cidInput(cid), select = h('select', { testid: 'link-pair' }, h('option', { value: '' }, 'Choose someone you already paired with'),
    ...pairs.map(pair => h('option', { value: pair.id }, pair.name)));
  const error = h('p', { role: 'alert', testid: 'link-error' });
  v.draw(h('h1', {}, 'Check who sent a shared link or document'),
    note('A link cannot tell us who sent it. Choose the person yourself. Do not give anyone your words because a link asks you to.'),
    h('label', {}, 'Document address (CID)', input),
    h('label', {}, 'Who do you think sent it?', select),
    !pairs.length && note('You have not paired with anyone yet. Call the person another way. Pair in person on a quiet day.'),
    error, button('Start my document check', async () => {
      if (!v.live()) return;
      if (!validLinkCid(input.value)) { error.textContent = 'Paste the complete document address (CID) from the document you are checking.'; return; }
      const pair = pairs.find(row => row.id === select.value);
      if (!pair) { error.textContent = 'Choose someone you already paired with.'; return; }
      const chosenCid = input.value;
      if (office) return withStaff(office, requestedHash, () => verifier(pair.id, chosenCid, office));
      return verifier(pair.id, chosenCid, null);
    }, 'primary', 'link-start'), warning(), link('Slow down', '#/slow-down'));
}

async function verifier(pairId, cid, office) {
  const v = view('Shared-document question'), pair = await getPair(pairId);
  if (!v.live()) return;
  if (!pair) return v.draw(h('h1', {}, 'That pair is no longer on this device'));
  const challenge = makeChallenge('other'), key = await directionKey(pair.secret, pair.role === 'a' ? 'b2a' : 'a2b');
  const expected = await linkResponseWords(key, challenge, cid);
  const answer = result => async () => {
    if (!v.live()) return;
    await history(pair, result, office);
    v.draw(h('h1', { testid: 'link-result' }, result === 'verified' ? 'The words matched for this document' : 'Slow down and use another way'),
      note(result === 'verified' ? 'This checks the paired device and this document address. It does not mean the document is safe or approve a payment.'
        : 'End this call. Call them on a number you already had. Do not send money, passwords or codes.'),
      link('Done', `#/p/${pairId}`, 'primary', 'link-done'));
  };
  v.draw(h('h1', {}, `Ask ${pair.name} about this shared link or document`), trustBadge(pair.trust, pair.vouchedBy), address(cid),
    note('Ask: did you send me this exact document? They must use the address from their own copy.'),
    h('p', {}, 'Say these two challenge words. Do not read the answer below to them.'), wordsBlock(toWords(challenge), 'link-challenge'),
    note('They open this app, choose your name, then “Answer a shared-link check”. They enter these two words and their document address.'),
    h('p', {}, 'They should answer:'), wordsBlock(expected, 'link-expected'),
    button('Same words', answer('verified'), 'primary', 'link-same'),
    button('Different words', answer('failed'), '', 'link-different'),
    button('They could not say any', answer('unanswered'), '', 'link-unanswered'), warning());
}

export async function answerLinkScreen(pairId, authorizedOffice) {
  const requestedHash = location.hash, [pair, office] = await Promise.all([getPair(pairId), getOffice()]);
  if (location.hash !== requestedHash) return;
  if (!pair) return missingPairScreen();
  if (office && !authorizedOffice) return withStaff(office, `#/p/${pairId}`, () => answerLinkScreen(pairId, office));
  const v = view('Answer a shared-link check', `#/p/${pairId}`), input = cidInput(''), typed = wordInputs(2, 'link-word');
  const error = h('p', { role: 'alert', testid: 'link-error' });
  v.draw(h('h1', {}, `Answer ${pair.name}'s shared-link check`),
    note('Only answer if you sent this document to them. If someone contacted you unexpectedly, they prove themselves first.'),
    h('label', {}, 'Document address (CID) from your own copy', input), typed.el, error,
    button('Review this document check', () => {
      if (!v.live()) return;
      const challenge = fromWords(typed.read()), cid = input.value;
      if (!validLinkCid(cid) || !challenge || challenge.length !== 2 || challenge[0] >> 6 !== 3) {
        error.textContent = 'Use your complete document address and their two shared-link challenge words.'; return;
      }
      v.draw(h('h1', { testid: 'link-kind' }, 'A SHARED LINK OR DOCUMENT'), address(cid),
        h('p', { class: 'big' }, office ? `Did anyone at ${office.name} send this exact document to ${pair.name}?` : `Did you send this exact document to ${pair.name}?`),
        button(office ? 'Yes, we sent it' : 'Yes, I sent it', async () => {
          if (!v.live()) return;
          const key = await directionKey(pair.secret, pair.role === 'a' ? 'a2b' : 'b2a');
          const response = await linkResponseWords(key, challenge, cid);
          if (!v.live()) return;
          await history(pair, 'answered', office);
          v.draw(h('h1', {}, `Read these to ${pair.name}`), wordsBlock(response, 'link-response'),
            link('Done', `#/p/${pairId}`, 'primary', 'link-done'));
        }, 'primary', 'link-yes'),
        button('No, or I do not know', async () => {
          if (!v.live()) return;
          await history(pair, 'declined', office);
          v.draw(h('h1', { testid: 'link-not-me' }, 'Do not read any words'),
            note(`End this call. Call ${pair.name} on a number you already had. Tell them you did not send this document.`),
            link('Done', `#/p/${pairId}`, 'primary', 'link-done'));
        }, '', 'link-no'));
    }, 'primary', 'link-review'), warning());
}
