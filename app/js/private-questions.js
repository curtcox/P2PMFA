/** A5 private questions: single-use cues saved with a pair on this device only. */
import { addHistory, updatePair } from './store.js';

export const MAX_QUESTIONS = 50;
export const MAX_QUESTION_TEXT = 160;

export const questionsFor = (pair) => (Array.isArray(pair.prompts) ? pair.prompts : []);

const change = (pairId, edit) => updatePair(pairId, (saved) => ({ ...saved, prompts: edit(questionsFor(saved)) }));

export const addQuestion = (pairId, text) => change(pairId, (saved) => {
  if (saved.length >= MAX_QUESTIONS) throw new Error('Too many saved questions');
  return [...saved, { id: crypto.randomUUID(), text: text.trim().slice(0, MAX_QUESTION_TEXT), created: Date.now(), usedAt: null }];
});

export const removeQuestion = (pairId, id) => change(pairId, (saved) => saved.filter((q) => q.id !== id));

/** Marks a question used, so it is not asked again, and records how the answer sounded. */
export async function useQuestion(pairId, id, result) {
  await change(pairId, (saved) => saved.map((q) => (q.id === id ? { ...q, usedAt: Date.now() } : q)));
  await addHistory({ pairId, kind: 'prompt', result, drill: false });
}
