/** Explicit SubEtha storage checks, using this page's separately connected sending route. */
import { claimReminderReceipt, finishReminderReceipt } from './reminder-storage.js';
import { readProviderReminderReceipt } from './online-alerts.js';

export async function checkReminderReceipt(id, handle, { revision, signal }) {
  handle = { ...handle };
  const row = await claimReminderReceipt(id, handle, { revision, signal });
  const receipt = await readProviderReminderReceipt(handle, row, { signal });
  receipt.signal.throwIfAborted();
  return finishReminderReceipt(id, row.storageFence, receipt.result, { revision, signal: receipt.signal });
}
