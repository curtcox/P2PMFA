/**
 * The checks between two paired people: everyday codes (spec §4), the request-bound special
 * question (§5), refreshing codes together (§6), and the calm "slow down" screen on failure.
 */
import * as P from '../core/protocol.js';
import { fromWords, toWords } from '../core/words.js';
import { addHistory, deletePair, getPair, historyFor, putPair } from '../store.js';
import { RELATIONS, relationOf } from '../relations.js';
import { currentStaff, officeQuestion } from '../office.js';
import { missingPairScreen, unknownLinkScreen } from './not-found.js';
import { getOffice, officeNotMe, withStaff } from './office.js';
import { back, button, formatDate, go, h, link, mount, note, onLeave, trustBadge, wordInputs, wordsBlock } from '../ui.js';

const now = () => Math.floor(Date.now() / 1000);
const KIND_TEXT = {
  money: { short: 'Money', ask: 'MONEY', question: 'Did you ask them for money?' },
  secret: { short: 'A code or password', ask: 'a CODE or PASSWORD', question: 'Did you ask them for a code or password?' },
  pickup: { short: 'To come and get them, or meet', ask: 'you to COME AND GET THEM or to meet', question: 'Did you ask them to come and get you, or to meet?' },
  other: { short: 'Something else', ask: 'SOMETHING ELSE', question: 'Did you ask them for something?' },
};

const keysFor = async (pair) => ({
  mine: await P.directionKey(pair.secret, pair.role === 'a' ? 'a2b' : 'b2a'),
  theirs: await P.directionKey(pair.secret, pair.role === 'a' ? 'b2a' : 'a2b'),
});

const practiceBanner = (drill) => drill && h('p', { class: 'banner practice', testid: 'practice' }, 'PRACTICE. Nothing real is being asked.');

export async function checkScreen(id, action, drill) {
  const pair = await getPair(id);
  if (!pair) return missingPairScreen();
  const screens = { check, mine, ask, answer, details, refresh };
  if (!Object.hasOwn(screens, action)) return unknownLinkScreen();
  const office = await getOffice();
  // An office device names who shows or checks words in its log (spec/institution-v1.md §4).
  if (office && action !== 'details') return withStaff(office, `#/p/${pair.id}`, () => screens[action](pair, drill, office));
  return screens[action](pair, drill, office);
}

async function record(pair, entry, drill) {
  const staff = (await getOffice()) ? currentStaff() : '';
  await addHistory({ pairId: pair.id, drill, ...entry, ...(staff ? { staff } : {}) });
}

/** Three outcome buttons for a spoken check. */
function outcome(pair, drill, kind, extra = {}) {
  const done = (result) => async () => {
    await record(pair, { kind, result, ...extra }, drill);
    if (result === 'verified') verified(pair, drill);
    else slowDown(pair, drill, result);
  };
  return h('div', { class: 'actions' },
    button('Same words', done('verified'), 'primary', 'same'),
    button('Different words', done('failed'), '', 'different'),
    button('They could not say any', done('unanswered'), '', 'unanswered'));
}

async function check(pair, drill) {
  const { theirs } = await keysFor(pair);
  const expected = await P.codeWords(theirs, P.windowAt(now()));
  const typed = wordInputs(3, 'heard');
  const retry = h('details', { class: 'fallback' },
    h('summary', {}, 'The words just changed? Type what they said'),
    typed.el,
    button('Check these words', async () => {
      const ok = await P.checkCode(theirs, typed.read(), now());
      await record(pair, { kind: 'code', result: ok ? 'verified' : 'failed' }, drill);
      if (ok) verified(pair, drill);
      else slowDown(pair, drill, 'failed');
    }, 'small', 'check-typed'));
  mount('Check them', back(`#/p/${pair.id}`), practiceBanner(drill),
    h('h1', {}, `Ask ${pair.name} to read you their words`),
    h('p', {}, 'They open this app, tap your name, then "show my words". Do not read these to them.'),
    h('p', { class: 'label' }, 'They should say:'),
    wordsBlock(expected, 'expected-words'),
    outcome(pair, drill, 'code'),
    retry);
}

async function mine(pair, drill, office) {
  const { mine: key } = await keysFor(pair);
  if (office) await record(pair, { kind: 'shown', result: 'shown' }, false);
  const words = h('div');
  const countdown = h('p', { class: 'note', testid: 'countdown' });
  const draw = async () => {
    const t = now();
    words.replaceChildren(wordsBlock(await P.codeWords(key, P.windowAt(t)), 'my-words'));
    const left = P.CODE_PERIOD_SECONDS - (t % P.CODE_PERIOD_SECONDS);
    countdown.textContent = `These words change in ${Math.ceil(left / 60)} minute${left > 60 ? 's' : ''}. They will still work for a while after that.`;
  };
  await draw();
  const shown = mount('My words', back(`#/p/${pair.id}`),
    h('h1', {}, `Read these to ${pair.name}`),
    words, countdown,
    note('Only read your words when you made the call or sent the message. If they contacted you, they prove themselves first.'));
  if (shown) {
    const timer = setInterval(draw, 5000);
    onLeave(() => clearInterval(timer));
  }
}

async function ask(pair, drill) {
  const choices = Object.entries(KIND_TEXT).map(([kind, t]) => button(t.short, () => askWith(pair, drill, kind), kind === 'money' ? 'primary' : '', `kind-${kind}`));
  mount('Special question', back(`#/p/${pair.id}`), practiceBanner(drill),
    h('h1', {}, `What is ${pair.name} asking for?`),
    h('p', {}, 'Their phone will show them what you are checking. A scammer cannot hide that from the real person.'),
    h('div', { class: 'actions' }, ...choices));
}

async function askWith(pair, drill, kind) {
  const { theirs } = await keysFor(pair);
  const challenge = P.makeChallenge(kind);
  const challengeWords = toWords(challenge);
  const expected = await P.responseWords(theirs, challenge);
  mount('Special question', back(`#/p/${pair.id}`), practiceBanner(drill),
    h('h1', {}, 'Say these two words to them'),
    wordsBlock(challengeWords, 'challenge-words'),
    h('p', {}, 'They open this app, tap your name, then "They gave me two words to answer", and type them in.'),
    h('p', { class: 'label' }, 'They should answer:'),
    wordsBlock(expected, 'expected-response'),
    outcome(pair, drill, 'request', { requestKind: kind }));
}

async function answer(pair, drill, office) {
  const typed = wordInputs(2, 'challenge');
  const error = h('p', { class: 'error', role: 'alert', testid: 'challenge-error' });
  const go2 = async () => {
    const challenge = fromWords(typed.read());
    if (!challenge || challenge.length !== 2) {
      error.textContent = 'Those are not two words from the list. Ask them to say them again, slowly.';
      return;
    }
    confirmKind(pair, drill, challenge, office);
  };
  mount('Answer', back(`#/p/${pair.id}`), practiceBanner(drill),
    h('h1', {}, `Type the two words ${pair.name} said`),
    typed.el, error,
    button('Next', go2, 'primary', 'challenge-next'));
  typed.focus();
}

async function confirmKind(pair, drill, challenge, office) {
  const kind = P.challengeKind(challenge);
  const t = KIND_TEXT[kind];
  mount('Answer', back(`#/p/${pair.id}`), practiceBanner(drill),
    h('p', { class: 'label' }, `${pair.name} is checking a request for`),
    h('h1', { class: 'kind', testid: 'request-kind' }, t.ask),
    h('p', { class: 'big', testid: 'request-question' }, office ? officeQuestion(office, pair.name, kind) : t.question),
    h('div', { class: 'actions' },
      button(office ? 'Yes, we did' : 'Yes, I asked', async () => {
        const { mine: key } = await keysFor(pair);
        const words = await P.responseWords(key, challenge);
        await record(pair, { kind: 'answer', result: 'answered', requestKind: kind }, drill);
        mount('Answer', back(`#/p/${pair.id}`), practiceBanner(drill),
          h('h1', {}, `Read these to ${pair.name}`), wordsBlock(words, 'response-words'),
          link('Done', `#/p/${pair.id}`, 'primary', 'done'));
      }, 'primary', 'asked-yes'),
      button(office ? 'No, or I do not know' : 'No, I did not ask', async () => {
        await record(pair, { kind: 'answer', result: 'declined', requestKind: kind }, drill);
        if (office) officeNotMe(office, pair, practiceBanner(drill));
        else notMe(pair, drill);
      }, '', 'asked-no')));
}

function notMe(pair, drill) {
  mount('Do not answer', practiceBanner(drill),
    h('h1', { testid: 'not-me' }, 'Do not read any words'),
    h('p', { class: 'big' }, `Someone may be pretending to be you to ${pair.name}, or pretending to be ${pair.name} to you.`),
    h('ol', { class: 'rules' },
      h('li', {}, 'End this call.'),
      h('li', {}, `Call ${pair.name} on the number you already have for them.`),
      h('li', {}, `Tell them: "Someone asked me to answer your check. It was not me asking."`)),
    link('Back', `#/p/${pair.id}`, 'primary'));
}

function verified(pair, drill) {
  mount('Checked', practiceBanner(drill),
    h('h1', { testid: 'verified' }, drill ? 'Practice done: the words matched' : 'The words matched'),
    h('p', {}, drill
      ? 'Well done. Practising now makes it easy when it matters.'
      : `The person you are talking to has ${pair.name}'s phone. For money, still take your time: nobody who loves you minds waiting.`),
    link('Done', `#/p/${pair.id}`, 'primary', 'done'));
}

/** Calm next steps after a failed, declined or unanswered check (Principle 7: no accusation). */
function slowDown(pair, drill, result) {
  mount('Slow down', practiceBanner(drill),
    h('h1', { testid: 'slow-down' }, 'Slow down'),
    !drill && link('I may have paid or shared something: get help now', '#/response', 'primary', 'response'),
    h('p', { class: 'big' }, result === 'unanswered' ? 'They could not give the words.' : 'The words did not match.'),
    h('p', {}, 'That does not prove anything bad. Phones get lost and people get flustered. But for now:'),
    h('ol', { class: 'rules' },
      h('li', {}, 'Do not send money, gift cards or codes on this call.'),
      h('li', {}, `Hang up. Call ${pair.name} back on the number you already have.`),
      h('li', {}, 'Tell someone you trust what happened.'),
      h('li', {}, 'If anyone says to keep this secret, that is a reason to tell someone.')),
    h('p', {}, 'A real emergency will still be real in ten minutes.'),
    !drill && link('Start a 10-minute pause timer', '#/slow-down', '', 'slow-down-timer-link'),
    link('Back', `#/p/${pair.id}`, 'primary', 'done'));
}

async function details(pair) {
  const history = (await historyFor(pair.id)).sort((a, b) => b.at - a.at).slice(0, 20);
  const nameInput = h('input', { type: 'text', value: pair.name, maxlength: '40', testid: 'rename' });
  const relation = h('select', { testid: 'relation' }, ...Object.entries(RELATIONS).map(([value, r]) =>
    h('option', { value, selected: value === relationOf(pair) }, r.label)));
  let armed = false;
  const del = button(`Delete ${pair.name} from this phone`, async () => {
    if (!armed) {
      armed = true;
      del.textContent = 'Tap again to delete. You will need to pair again in person.';
      del.classList.add('danger');
      return;
    }
    await deletePair(pair.id);
    go('#/');
  }, '', 'delete-pair');
  mount('Details', back(`#/p/${pair.id}`),
    h('h1', {}, pair.name),
    h('p', {}, trustBadge(pair.trust, pair.vouchedBy), ` Paired ${formatDate(pair.created)}.`),
    pair.trust === 'remote-vouched' && pair.vouchedBy && note(`Vouched by ${pair.vouchedBy.name} on ${formatDate(pair.vouchedBy.at)}. Pair in person when you can for the highest trust level.`),
    pair.trust !== 'in-person' && link('Ask a trusted person to vouch for this remote pair', `#/p/${pair.id}/vouch`, '', 'details-vouch'),
    h('label', {}, 'Name', nameInput),
    h('label', {}, 'Who they are to you', relation),
    note('This changes only the advice shown on this phone. Codes and checks stay the same.'),
    button('Save', async () => {
      const latest = await getPair(pair.id);
      if (!latest) return go('#/');
      await putPair({ ...latest, name: nameInput.value.trim() || latest.name, relation: relation.value });
      go(`#/p/${pair.id}`);
    }, 'small', 'save-rename'),
    h('h2', {}, 'Refresh your codes'),
    h('p', {}, 'Do this together now and then, and after a phone was lost or shared. Old copies of the app stop working.'),
    link('Refresh our codes together', `#/p/${pair.id}/refresh`, '', 'go-refresh'),
    pair.previous && button('Our codes stopped matching after a refresh: go back one step', async () => {
      await putPair({ ...pair, secret: pair.previous, previous: null, epoch: pair.epoch - 1 });
      go(`#/p/${pair.id}`);
    }, 'quiet', 'undo-refresh'),
    h('h2', {}, 'Recent checks'),
    history.length
      ? h('ul', { class: 'history', testid: 'history' }, ...history.map((x) => h('li', {}, `${formatDate(x.at)}: ${x.drill ? 'practice ' : ''}${x.kind}${x.requestKind ? ` (${x.requestKind})` : ''}, ${x.result}`)))
      : h('p', {}, 'None yet.'),
    h('h2', {}, 'Remove'),
    del);
}

async function refresh(pair) {
  const next = await P.ratchet(pair.secret);
  const words = await P.confirmWords(next);
  mount('Refresh', back(`#/p/${pair.id}/details`),
    h('h1', {}, 'Both of you: compare these words'),
    h('p', {}, `${pair.name} should be on this same screen now.`),
    wordsBlock(words, 'refresh-words'),
    h('div', { class: 'actions' },
      button('The words match', async () => {
        await putPair({ ...pair, previous: pair.secret, secret: next, epoch: (pair.epoch || 0) + 1 });
        await record(pair, { kind: 'refresh', result: 'verified' }, false);
        go(`#/p/${pair.id}`);
      }, 'primary', 'refresh-match'),
      link('They are different: cancel', `#/p/${pair.id}/details`, '', 'refresh-cancel')));
}
