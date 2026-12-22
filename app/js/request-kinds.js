/**
 * Plain words for each kind of request a special question can be about (spec §5). The kinds are
 * KINDS in core/protocol.js; request-kinds.test.js checks that every one has words here.
 *   short: what the checker taps         meeting: the same, in a work meeting
 *   ask, question: shown to the person being checked
 *   office: how an office's staff are asked about it
 */
export const KIND_TEXT = Object.freeze({
  money: { short: 'Money', meeting: 'Money or a payment change', ask: 'MONEY', question: 'Did you ask them for money?', office: 'money' },
  secret: { short: 'A code or password', meeting: 'A code or password', ask: 'a CODE or PASSWORD', question: 'Did you ask them for a code or password?', office: 'a code or password' },
  pickup: { short: 'To come and get them, or meet', ask: 'you to COME AND GET THEM or to meet', question: 'Did you ask them to come and get you, or to meet?', office: 'meeting them' },
  other: { short: 'Something else', meeting: 'Something else', ask: 'SOMETHING ELSE', question: 'Did you ask them for something?', office: 'anything' },
});
