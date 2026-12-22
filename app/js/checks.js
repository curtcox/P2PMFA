/**
 * Checks between two paired people: which words to say and to expect, and the local record of
 * each check. Everyday codes are spec §4, special questions §5, refreshing codes §6, and
 * shared-document questions spec/link-check-v1.md. Screens never handle the pair's keys.
 */
import * as P from './core/protocol.js';
import { linkResponseWords } from './core/link-check.js';
import { fromWords, toWords } from './core/words.js';
import { currentStaff, getOffice } from './office.js';
import { addHistory, allHistory, historyFor, updatePair } from './store.js';

const seconds = () => Math.floor(Date.now() / 1000);
const theirKey = (pair) => P.directionKey(pair.secret, P.incoming(pair));
const myKey = (pair) => P.directionKey(pair.secret, P.outgoing(pair));

/** Newest first. */
export const checksWith = async (pairId) => (await historyFor(pairId)).sort((a, b) => b.at - a.at);

/** Ids of the pairs checked or practised with in the last `ms`. */
export async function checkedWithin(ms) {
  const since = Date.now() - ms;
  return new Set((await allHistory()).filter((entry) => entry.at >= since).map((entry) => entry.pairId));
}

/** Saves one check. An office device also names who did it (spec/institution-v1.md §4). */
export async function recordCheck(pair, entry) {
  const staff = (await getOffice()) ? currentStaff() : '';
  await addHistory({ pairId: pair.id, drill: false, ...entry, ...(staff ? { staff } : {}) });
}

/** The words they should say now. */
export const expectedWords = async (pair, now = seconds()) => P.codeWords(await theirKey(pair), P.windowAt(now));
/** Whether the words they said are right now, or were a moment ago. */
export const heardRightWords = async (pair, heard, now = seconds()) => P.checkCode(await theirKey(pair), heard, now);
/** My words now, and how long until they change. */
export const myWords = async (pair, now = seconds()) => ({
  words: await P.codeWords(await myKey(pair), P.windowAt(now)),
  secondsLeft: P.CODE_PERIOD_SECONDS - (now % P.CODE_PERIOD_SECONDS),
});

/** A new special question: two words to say to them and the words they should answer. */
export async function askQuestion(pair, kind) {
  const challenge = P.makeChallenge(kind);
  return { challenge: toWords(challenge), expected: await P.responseWords(await theirKey(pair), challenge) };
}

/** The question behind two words they said, or null if those are not two words from the list. */
export function readQuestion(words) {
  const challenge = fromWords(words);
  return challenge?.length === 2 ? { challenge, kind: P.challengeKind(challenge) } : null;
}
export const answerQuestion = async (pair, { challenge }) => P.responseWords(await myKey(pair), challenge);

/** The same, about one exact document. These questions always use the kind "other". */
export async function askAboutDocument(pair, cid) {
  const challenge = P.makeChallenge('other');
  return { challenge: toWords(challenge), expected: await linkResponseWords(await theirKey(pair), challenge, cid) };
}
export function readDocumentQuestion(words) {
  const question = readQuestion(words);
  return question?.kind === 'other' ? question : null;
}
export const answerAboutDocument = async (pair, { challenge }, cid) => linkResponseWords(await myKey(pair), challenge, cid);

/** The next codes for this pair, with words to compare aloud before saveRefresh(). */
export async function prepareRefresh(pair) {
  const secret = await P.ratchet(pair.secret);
  return { pairId: pair.id, epoch: pair.epoch || 0, secret, words: await P.confirmWords(secret) };
}

const sameEpoch = (saved, epoch) => {
  if ((saved.epoch || 0) !== epoch) throw new Error('Your codes were already changed on this device. Open this person again.');
};

export async function saveRefresh({ pairId, epoch, secret }) {
  await updatePair(pairId, (saved) => {
    sameEpoch(saved, epoch);
    return { ...saved, previous: saved.secret, secret, epoch: epoch + 1 };
  });
  await recordCheck({ id: pairId }, { kind: 'refresh', result: 'verified' });
}

/** Goes back to the codes before the last refresh. */
export const undoRefresh = (pair) => updatePair(pair.id, (saved) => {
  sameEpoch(saved, pair.epoch || 0);
  if (!saved.previous) throw new Error('There are no earlier codes to go back to.');
  return { ...saved, secret: saved.previous, previous: null, epoch: saved.epoch - 1 };
});
