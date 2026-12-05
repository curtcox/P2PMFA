/**
 * S12 relationship labels for a pair: kept only on this device, never part of the protocol.
 * A label changes the guidance shown, never the codes, checks or trust level.
 */

export const RELATIONS = {
  personal: { label: 'Family or friend', short: '' },
  work: { label: 'Someone I work with', short: 'Work' },
  advisor: { label: 'My banker or advisor', short: 'Banker or advisor' },
  institution: { label: 'My bank or a company I use', short: 'Bank or company' },
  customer: { label: 'My customer or client', short: 'Customer' },
};

export const relationOf = (pair) => (Object.hasOwn(RELATIONS, pair?.relation) ? pair.relation : 'personal');

/** Guidance for the pair screen. Returns null for family and friends. */
export function relationGuide(pair) {
  const name = pair?.name || 'them';
  switch (relationOf(pair)) {
    case 'work':
      return {
        title: 'At work',
        lines: [
          `If ${name} asks for a payment change or a large transfer, call back on a number you already had and bring in a second person.`,
          'Nobody, however senior, asks you to skip that. A request to skip it is the warning sign.',
        ],
        action: { label: 'Check a payment change', href: '#/payment-change' },
      };
    case 'advisor':
      return {
        title: 'Your banker or advisor',
        lines: [
          'A real bank or advisor will not ask you to move money to keep it safe, buy gift cards or crypto, read out a code they sent you, or keep a secret.',
          `If "${name}" asks for any of these, ask the special question. Then call back on the number on your card, statement or contract.`,
        ],
        action: null,
      };
    case 'institution':
      return {
        title: 'Your bank or company',
        lines: [
          `Their staff change. Anyone who really works at ${name} can get these words, even someone you have never met.`,
          'When they call or message you, ask for their words before you talk about anything else. If they cannot say them, hang up and call the number on your card or statement.',
          'A real bank never asks you to move money to keep it safe, buy gift cards or crypto, or read out a code. If they ask for money, ask the special question too.',
        ],
        action: null,
      };
    case 'customer':
      return {
        title: 'Your customer or client',
        lines: [
          `When you contact ${name}, show your words first. You made contact, so you prove first.`,
          'Never ask them to read you a code, move money to keep it safe, or keep a call secret.',
        ],
        action: null,
      };
    default:
      return null;
  }
}
