/** Explicit SubEtha storage checks, using this page's separately connected sending route. */
import { claimReminderReceipt, finishReminderReceipt } from './reminder-storage.js';
import { readProviderReminderReceipt } from './online-alerts.js';

export function reminderStorageMessage(row) {
  if (row.storageReceiptId) return row.storageCheckState === 'stored'
    ? 'SubEtha storage was confirmed for this exact encrypted reminder. This does not prove your person opened it.'
    : 'An earlier check confirmed this exact reminder in SubEtha storage. The latest check is unconfirmed. This does not prove your person opened it.';
  return 'SubEtha storage is unconfirmed. Do not send the reminder again. Use another way to reach your person.';
}

export async function checkReminderReceipt(id, handle, { revision, signal }) {
  handle = { ...handle };
  const row = await claimReminderReceipt(id, handle, { revision, signal });
  const receipt = await readProviderReminderReceipt(handle, row, { signal });
  receipt.signal.throwIfAborted();
  return finishReminderReceipt(id, row.storageFence, receipt.result, { revision, signal: receipt.signal });
}
