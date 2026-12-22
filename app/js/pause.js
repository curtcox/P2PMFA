/** The 10-minute slow-down pause: one end time on this device. Nobody is alerted. */
import { getSetting, setSetting } from './store.js';

const SETTING = 'slowDownUntil';
const PAUSE_MS = 10 * 60 * 1000;

// The pause still shows on this screen when it cannot be saved, so a failure is not an error.
const save = async (until) => {
  await setSetting(SETTING, until).catch(() => {});
  return until;
};

export const startPause = () => save(Date.now() + PAUSE_MS);
export const endPause = () => save(null);

/** When the pause that is running ends. Starts one if none is. */
export async function currentPause() {
  const until = await getSetting(SETTING);
  return typeof until === 'number' && until > Date.now() ? until : startPause();
}
