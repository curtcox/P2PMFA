/**
 * S12 meeting check: in a work video or phone meeting, check each paired person who is asking for
 * something, one by one, by a private channel. Every face and voice in a meeting can be faked at
 * once, so each person is checked on their own and nothing is acted on until all have answered.
 * Pure helpers; the screen is screens/meeting.js. Nothing here is saved or sent.
 */
import { relationOf } from './relations.js';

export const MEETING_KINDS = Object.freeze(['money', 'secret', 'other']);
export const MAX_MEETING_PEOPLE = 12;

const WORK_FIRST = { work: 0, advisor: 1, institution: 1, customer: 2, personal: 3 };

/** Pairs in the order the picker shows them: work relations first, then by name. */
export function meetingOrder(pairs) {
  return [...pairs].sort((a, b) =>
    WORK_FIRST[relationOf(a)] - WORK_FIRST[relationOf(b)] || a.name.localeCompare(b.name));
}

/**
 * Where a meeting check stands.
 * @param {{name: string, result: null|'verified'|'failed'|'unanswered'}[]} people
 */
export function meetingSummary(people) {
  const waiting = people.filter((p) => !p.result).map((p) => p.name);
  const problems = people.filter((p) => p.result && p.result !== 'verified').map((p) => p.name);
  const checked = people.filter((p) => p.result === 'verified').map((p) => p.name);
  return {
    checked,
    waiting,
    problems,
    finished: people.length > 0 && waiting.length === 0,
    allMatched: people.length > 0 && checked.length === people.length,
  };
}

const list = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Calm next steps for the summary. Never a verdict about anyone in the meeting. */
export function meetingAdvice(summary) {
  if (summary.problems.length) {
    return {
      title: 'Do not act on this meeting yet',
      lines: [
        `The check did not work for ${list(summary.problems)}. That does not prove anything bad, but for now:`,
        'Do not pay, change bank details or share a code or password because of this meeting.',
        `Call ${list(summary.problems)} on a number you already had, not one from the meeting or its invitation.`,
        'Tell a second person at work what happened.',
      ],
    };
  }
  if (!summary.finished) {
    return {
      title: 'Not finished',
      lines: [`Still to check: ${list(summary.waiting)}. Wait until everyone who is asking has answered.`],
    };
  }
  return {
    title: 'Everyone you checked gave the right words',
    lines: [
      'Each of them has their own paired phone. Still follow your usual rules: a call back on a known number and a second person for payment changes and large transfers.',
    ],
  };
}
