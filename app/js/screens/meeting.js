/**
 * Meeting check screen (S12): pick the paired people in a work meeting who are asking for
 * something, then give each their own special question by a private channel. Uses protocol §5
 * unchanged; each person answers on their own phone with "They gave me two words to answer".
 * Challenges and results stay in this screen's memory; each result is added to that pair's history.
 */
import * as P from '../core/protocol.js';
import { toWords } from '../core/words.js';
import { addHistory, listPairs } from '../store.js';
import { currentStaff } from '../office.js';
import { MAX_MEETING_PEOPLE, MEETING_KINDS, meetingAdvice, meetingOrder, meetingSummary } from '../meeting.js';
import { RELATIONS, relationOf } from '../relations.js';
import { back, button, h, link, mount, note, wordsBlock } from '../ui.js';
import { getOffice, withStaff } from './office.js';

const KIND_LABEL = { money: 'Money or a payment change', secret: 'A code or password', other: 'Something else' };
const RESULT_TEXT = { verified: 'Same words', failed: 'Different words', unanswered: 'Could not say any' };

export async function meetingScreen() {
  const pairs = meetingOrder(await listPairs());
  if (!pairs.length) {
    return mount('Meeting check', back(),
      h('h1', { testid: 'meeting-title' }, 'Check people in a meeting'),
      h('p', {}, 'You have not paired with anyone yet. Pair with colleagues in person first.'),
      link('Pair with someone', '#/pair', 'primary'));
  }
  const ticks = pairs.map((pair) => {
    const input = h('input', { type: 'checkbox', testid: `meeting-pick-${pair.name}` });
    const short = RELATIONS[relationOf(pair)].short;
    return { pair, input, el: h('label', { class: 'pair-link' }, input, ' ', pair.name, short && [' ', h('span', { class: 'badge' }, short)]) };
  });
  const error = h('p', { class: 'error', role: 'alert', testid: 'meeting-error' });
  const next = () => {
    const chosen = ticks.filter((t) => t.input.checked).map((t) => t.pair);
    if (!chosen.length) {
      error.textContent = 'Tick at least one person.';
      return;
    }
    if (chosen.length > MAX_MEETING_PEOPLE) {
      error.textContent = `Check at most ${MAX_MEETING_PEOPLE} people at a time.`;
      return;
    }
    chooseKind(chosen);
  };
  mount('Meeting check', back(),
    h('h1', { testid: 'meeting-title' }, 'Check people in a meeting'),
    h('p', { class: 'big' }, 'Faces and voices in a video or phone meeting can all be faked at the same time.'),
    h('ol', { class: 'rules' },
      h('li', {}, 'Check each person who is asking for money, a payment change, a code or a secret.'),
      h('li', {}, 'Send each one their words privately: a direct message, or a call to a number you already had.'),
      h('li', {}, 'Act on nothing until everyone you are checking has answered.')),
    h('h2', {}, 'Who is asking?'),
    ...ticks.map((t) => t.el),
    error,
    button('Next', next, 'primary', 'meeting-next'));
}

function chooseKind(people) {
  mount('Meeting check', back('#/meeting'),
    h('h1', {}, 'What is being asked for?'),
    h('p', {}, 'Their phones will show them what you are checking.'),
    h('div', { class: 'actions' }, ...MEETING_KINDS.map((kind) =>
      button(KIND_LABEL[kind], () => start(people, kind), kind === 'money' ? 'primary' : '', `meeting-kind-${kind}`))));
}

async function start(people, kind) {
  const office = await getOffice();
  if (office) return withStaff(office, '#/meeting', () => cards(people, kind, office));
  return cards(people, kind, null);
}

async function cards(people, kind, office) {
  const rows = await Promise.all(people.map(async (pair) => {
    const theirs = await P.directionKey(pair.secret, pair.role === 'a' ? 'b2a' : 'a2b');
    const challenge = P.makeChallenge(kind);
    return { pair, name: pair.name, result: null, challenge: toWords(challenge), expected: await P.responseWords(theirs, challenge) };
  }));
  const summary = h('section', { class: 'sharing-feature', testid: 'meeting-summary', 'aria-live': 'polite' });
  const drawSummary = () => {
    const s = meetingSummary(rows);
    const advice = meetingAdvice(s);
    summary.replaceChildren(
      h('h2', { testid: 'meeting-summary-title' }, advice.title),
      ...advice.lines.map((line) => h('p', {}, line)),
      s.problems.length > 0 && h('div', { class: 'actions' },
        link('Start a 10-minute pause timer', '#/slow-down', '', 'meeting-slow-down'),
        link('Money already went: get help now', '#/response', '', 'meeting-response')));
  };
  const card = (row, i) => {
    const status = h('p', { class: 'big', testid: `meeting-status-${i}` });
    const answer = (result) => async () => {
      row.result = result;
      const staff = office ? currentStaff() : '';
      await addHistory({ pairId: row.pair.id, drill: false, kind: 'request', result, requestKind: kind, meeting: true, ...(staff ? { staff } : {}) });
      status.textContent = RESULT_TEXT[result];
      buttons.remove();
      drawSummary();
    };
    const buttons = h('div', { class: 'actions' },
      button('Same words', answer('verified'), 'primary', `meeting-same-${i}`),
      button('Different words', answer('failed'), '', `meeting-different-${i}`),
      button('They could not say any', answer('unanswered'), '', `meeting-unanswered-${i}`));
    return h('section', { class: 'sharing-feature', testid: `meeting-card-${i}` },
      h('h2', {}, row.name),
      h('p', { class: 'label' }, 'Send them privately:'),
      wordsBlock(row.challenge, `meeting-challenge-${i}`),
      h('p', { class: 'label' }, 'They should answer:'),
      wordsBlock(row.expected, `meeting-expected-${i}`),
      buttons, status);
  };
  drawSummary();
  mount('Meeting check', back('#/meeting'),
    h('h1', {}, `Checking ${rows.length === 1 ? rows[0].name : `${rows.length} people`}`),
    note('Do not say these words aloud in the meeting. Each person opens this app, taps your name, then "They gave me two words to answer".'),
    ...rows.map(card),
    summary);
}
