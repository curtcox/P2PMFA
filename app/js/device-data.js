/** Everything this app keeps on this device. */
import { deleteReports } from './problem-reports.js';
import { sharing } from './sharing.js';
import { wipe } from './store.js';

/** Stops all sharing, then deletes every pair, sheet, setting, history entry and waiting problem report. */
export async function deleteEverything() {
  sharing.forgetConsent();
  deleteReports();
  await wipe();
}
