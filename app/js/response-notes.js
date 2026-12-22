/** Private notes after a possible scam (S5), kept on this device until the person deletes them. */
import { getSetting, setSetting, updateSetting } from './store.js';

const SETTING = 'responseNotes';
export const MAX_NOTES = 200;
export const MAX_NOTE_TEXT = 1000;

const fresh = (entries = []) => ({ startedAt: Date.now(), done: {}, entries });
const change = (edit) => updateSetting(SETTING, (saved) => {
  if (!saved) throw new Error('These notes are no longer on this device.');
  return edit(saved);
});

/** { startedAt, done: { [step id]: time }, entries: [{ at, text }] }, or nothing before notes are started. */
export const getNotes = () => getSetting(SETTING);
export const startNotes = () => updateSetting(SETTING, (saved) => saved || fresh());
export const deleteNotes = () => setSetting(SETTING, null);
export const markStepDone = (stepId) => change((notes) => ({ ...notes, done: { ...notes.done, [stepId]: Date.now() } }));

export const addNote = (text) => change((notes) => {
  if (notes.entries.length >= MAX_NOTES) throw new Error('These notes are full.');
  return { ...notes, entries: [...notes.entries, { at: Date.now(), text: text.trim().slice(0, MAX_NOTE_TEXT) }] };
});

/** Adds a summary from another screen. Starts notes if needed, and drops the oldest entry when full. */
export const addSummary = (text) => updateSetting(SETTING, (saved) => {
  const entry = { at: Date.now(), text };
  return Array.isArray(saved?.entries) ? { ...saved, entries: [...saved.entries.slice(1 - MAX_NOTES), entry] } : fresh([entry]);
});
