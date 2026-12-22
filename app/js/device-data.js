/** Everything this app keeps on this device. */
import { sharing } from './sharing.js';
import { wipe } from './store.js';

/** Stops all sharing, then deletes every pair, sheet, setting and history entry. */
export async function deleteEverything() {
  sharing.forgetConsent();
  await wipe();
}
