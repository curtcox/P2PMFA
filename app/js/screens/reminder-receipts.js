import { listReminders } from '../reminder-storage.js';
import { checkReminderReceipt, reminderStorageMessage } from '../reminder-receipts.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES, FEATURES } from '../disclosures.js';
import { button, formatDate, h, note } from '../ui.js';

/** Local ledger display; a read begins only after separate consent and an explicit tap. */
export function reminderReceiptControls(pair, { handle, signal, active }) {
  const revision = sharing.state().revision, statement = DISCLOSURES.find(s => s.feature === FEATURES.reminders);
  const consent = h('input', { type: 'checkbox', testid: 'reminder-receipt-consent' });
  const status = h('p', { role: 'status', testid: 'reminder-receipt-status' }, 'No storage check has been requested on this page.');
  const ledger = h('div', { testid: 'reminder-receipt-ledger' });
  let busy = false;
  const el = h('section', { hidden: true }, h('h2', {}, 'Check a scheduled practice'),
    note('Connect the reminder’s saved sending route above. This check reads SubEtha storage. It does not schedule or send the reminder again. A stored message does not prove your person opened it.'),
    h('details', {}, h('summary', {}, 'Reminder sharing details'), h('p', {}, statement.summary), ...statement.sends.map(item => h('dl', {},
      ...Object.entries(item).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)])))),
    h('label', {}, consent, ' I agree to check saved reminder receipts using my connected SubEtha account.'), status, ledger);

  async function refresh() {
    const rows = (await listReminders()).filter(row => row.pairId === pair.id && row.state !== 'prepared');
    if (!active() || signal.aborted) return;
    el.hidden = !rows.length;
    ledger.replaceChildren(...rows.map(row => h('section', {}, h('h3', {}, 'PRACTICE reminder'),
      h('p', {}, formatDate(Date.parse(row.at))), note(reminderStorageMessage(row)),
      row.storageReceiptId && h('p', { class: 'receipt' }, `SubEtha receipt: ${row.storageReceiptId}`),
      button('Check this reminder in SubEtha', async () => {
        if (!active() || signal.aborted || busy) return;
        busy = true; ledger.querySelectorAll('button').forEach(b => { b.disabled = true; });
        try {
          if (!consent.checked) throw new Error('Read and agree to the reminder sharing details first.');
          const selected = handle();
          if (!selected) throw new Error('Connect this reminder’s saved sending route above first.');
          sharing.allow(FEATURES.reminders, 'own-account', revision);
          const result = await checkReminderReceipt(row.id, selected, { revision, signal });
          if (active() && !signal.aborted) status.textContent = reminderStorageMessage(result);
        } catch (error) {
          if (active() && !signal.aborted) status.textContent = error.name === 'AbortError' ? 'This storage check stopped. Check again after reconnecting.' : error.message || 'Storage could not be confirmed. Use another way to reach your person.';
        } finally {
          busy = false;
          if (active() && !signal.aborted) {
            try { await refresh(); } catch { status.textContent = 'Saved reminder receipts could not be reopened.'; }
            ledger.querySelectorAll('button').forEach(b => { b.disabled = false; });
          }
        }
      }, '', `reminder-receipt-check-${row.id}`))));
  }
  return { el, refresh };
}
