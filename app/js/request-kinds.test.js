import { expect, it } from 'vitest';
import { KINDS } from './core/protocol.js';
import { MEETING_KINDS } from './meeting.js';
import { KIND_TEXT } from './request-kinds.js';

it('has words for every kind of request in the protocol, and for the ones a meeting offers', () => {
  expect(Object.keys(KIND_TEXT)).toEqual([...KINDS]);
  for (const words of Object.values(KIND_TEXT)) for (const use of ['short', 'ask', 'question', 'office']) expect(words[use]).toBeTruthy();
  for (const kind of MEETING_KINDS) expect(KIND_TEXT[kind].meeting).toBeTruthy();
});
