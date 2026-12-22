/** The name this person chose, shown only to the people they pair with. */
import { cleanName } from './messages.js';
import { getSetting, setSetting } from './store.js';

export const getMyName = () => getSetting('myName');

/** Returns false, and saves nothing, when the name is empty. */
export async function saveMyName(value) {
  const name = cleanName(value);
  if (name) await setSetting('myName', name);
  return Boolean(name);
}
