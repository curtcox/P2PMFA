import { SERVICES } from '../services.js';
import { allProviderAlertChannels } from '../alert-storage.js';
import { listPairs } from '../store.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES, FEATURES } from '../disclosures.js';
import { reminderDefinitions } from '../providers/cronly-setup.js';
import { listReminders } from '../reminder-storage.js';
import { reminderStorageMessage } from '../reminder-receipts.js';
import { connectReminders, disconnectReminders, quoteReminder, scheduleReminder, checkReminder, quoteReminderCancellation, cancelReminder } from '../reminders.js';
import { back, button, formatDate, h, link, mount, note, onLeave } from '../ui.js';

const dollars = value => `$${(value / 1000000).toFixed(6)}`;
const states = { prepared: 'Prepared here. Not scheduled.', scheduled: 'Scheduled by Cronly. Delivery is not confirmed.',
  unconfirmed: 'Outcome unconfirmed. Check the saved status. Do not schedule this reminder again.',
  cancelling: 'Cancellation unconfirmed. The reminder may still run. Check its saved status.',
  cancelled: 'Cancellation confirmed by Cronly.', dispatching: 'Cronly has started dispatch. Cancellation may be too late.',
  dispatched: 'Cronly handed the run to its queue. This does not prove delivery or a human read.',
  refused: 'Cronly refused the run. Use another way to reach your person.', needs_attention: 'The run needs attention in Cronly. It may already have run. Use another way.' };

export async function remindersScreen() {
  const [channels, pairs] = await Promise.all([allProviderAlertChannels(), listPairs()]);
  const revision = sharing.state().revision, controller = new AbortController(), signal = controller.signal;
  let active = false, busy = false, connected = false, draft = null, selection = 0, connectionController = null;
  const job = h('input', { value: 'p2pmfa-reminder', autocomplete: 'off', spellcheck: 'false', testid: 'reminder-job' });
  const routes = channels.filter(c => c.verified && c.providerBinding.purpose === 'send');
  const route = h('select', { testid: 'reminder-route' }, ...routes.map(c => h('option', { value: c.id }, `${pairs.find(p => p.id === c.pairId)?.name || 'Paired person'} — ${c.providerBinding.topic}`)));
  const at = h('input', { type: 'datetime-local', testid: 'reminder-at' });
  const consent = h('input', { type: 'checkbox', testid: 'reminder-consent' });
  const trusted = h('input', { type: 'checkbox', testid: 'reminder-trusted' });
  const definitions = h('pre', { class: 'evidence-notes', testid: 'reminder-definitions' });
  const status = h('p', { role: 'status', testid: 'reminder-status' }, 'Off. Sign in only when you want to set up or check a reminder.');
  const ledger = h('div', { testid: 'reminder-ledger' }), frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  const price = h('p', { testid: 'reminder-price' }), actions = [];
  const agree = () => {
    if (!consent.checked) throw new Error('Read and agree to the reminder sharing details first.');
    sharing.allow(FEATURES.reminders, 'own-account', revision);
  };
  const action = (label, testid, work) => {
    const el = button(label, async () => {
      if (!active || busy || signal.aborted) return;
      busy = true; actions.forEach(b => { b.disabled = true; });
      for (const field of [job, route, at, consent, trusted]) field.disabled = true;
      try { agree(); await work(); }
      catch (error) { if (active) status.textContent = `${error.message || 'This action stopped.'} Any attempted scheduling or cancellation may already have reached Cronly.`; }
      finally { busy = false; if (active) { actions.forEach(b => { b.disabled = false; });
        for (const field of [job, route, at, consent, trusted]) field.disabled = false;
        try { await refresh(); } catch { if (active) status.textContent += ' Saved reminders could not be reopened.'; }
      } }
    }, '', testid);
    actions.push(el); return el;
  };
  const requireConnection = () => { if (!connected) throw new Error('Sign in to Cronly for this page first.'); };
  async function refresh() {
    const rows = await listReminders();
    if (!active) return;
    actions.splice(3); // Drop controls from the previous ledger render.
    ledger.replaceChildren(...rows.map(row => h('section', {}, h('h3', {}, 'PRACTICE reminder'),
      h('p', {}, `${formatDate(Date.parse(row.at))} · ${row.job} · ${row.account}`),
      h('p', {}, states[row.state] || states.unconfirmed), row.onceId && h('p', { class: 'receipt' }, `Cronly receipt: ${row.onceId}`),
      row.state !== 'prepared' && note(reminderStorageMessage(row)),
      row.storageReceiptId && h('p', { class: 'receipt' }, `SubEtha receipt: ${row.storageReceiptId}`),
      row.state !== 'prepared' && link('Check this reminder’s SubEtha receipt', `#/p/${row.pairId}/alerts`, '', `reminder-receipt-route-${row.id}`),
      row.state !== 'prepared' && action('Check this saved reminder', `reminder-check-${row.id}`, async () => {
        requireConnection(); const result = await checkReminder(row.id, { signal });
        if (active) status.textContent = states[result.state];
      }),
      row.onceId && !['cancelled', 'refused', 'dispatched'].includes(row.state) && action('Check cancellation price', `reminder-cancel-quote-${row.id}`, async () => {
        requireConnection(); const fee = await quoteReminderCancellation(row.id, { signal });
        if (active) status.textContent = `Cancellation: ${dollars(fee)}. Review this price, then confirm cancellation within one minute.`;
      }),
      row.onceId && !['cancelled', 'refused', 'dispatched'].includes(row.state) && action('I agree to this price: cancel this reminder', `reminder-cancel-${row.id}`, async () => {
        requireConnection(); const result = await cancelReminder(row.id, { signal });
        if (active) status.textContent = states[result.state];
      }))));
  }
  const connect = action('Sign in with DBA and check this Cronly job', 'reminder-connect', async () => {
    if (!trusted.checked) throw new Error('Review the Cronly job and its SubEtha permission first.');
    connected = false; draft = null; price.textContent = '';
    connectionController?.abort(); connectionController = new AbortController();
    document.body.append(frameBox);
    const account = await connectReminders(job.value.trim(), frameBox, { revision, signal: AbortSignal.any([signal, connectionController.signal]) });
    if (active && !signal.aborted) { connected = true; status.textContent = `Cronly account ${account.account} checked. Job ${account.job} matches the dedicated reminder settings.`; }
  });
  const quote = action('Prepare this reminder and check its price', 'reminder-quote', async () => {
    requireConnection(); draft = null; price.textContent = '';
    const chosen = selection;
    const selected = routes.find(c => c.id === route.value), time = new Date(at.value);
    if (!selected || !Number.isFinite(time.getTime())) throw new Error('Choose a verified sending route and a future reminder time.');
    const row = await quoteReminder(selected, time.toISOString(), { signal });
    if (active && selection === chosen) { draft = row; price.textContent = `Schedule: ${dollars(row.quote.schedulingFeeMicrodollars)}. Cronly execution limit: ${dollars(row.executionLimitMicrodollars)}. DBA and SubEtha charges are separate. Time: ${formatDate(Date.parse(row.at))}.`;
      status.textContent = 'Prepared and priced. Review the time and person, then confirm scheduling. No reminder has been scheduled yet.'; }
  });
  const schedule = action('I agree to this price: schedule this PRACTICE reminder', 'reminder-schedule', async () => {
    requireConnection(); if (!draft) throw new Error('Prepare a reminder and review its price first.');
    const id = draft.id; draft = null;
    const result = await scheduleReminder(id, { signal });
    if (active) status.textContent = states[result.state];
  });
  const showDefinitions = () => { try { definitions.textContent = JSON.stringify(reminderDefinitions(job.value.trim()), null, 2); } catch { definitions.textContent = 'Enter the dedicated job name.'; } };
  showDefinitions();
  const statement = DISCLOSURES.find(s => s.feature === FEATURES.reminders);
  active = mount('Optional reminders', back(), h('h1', {}, 'Optional PRACTICE reminders'),
    note('Ask a paired person to practise calling you back at a chosen time. The encrypted reminder stays readable for ten minutes after that time. Agree on the practice together first.'),
    note('This does not start, end or cancel a DBA wait. Scheduling does not prove delivery. Use another way for urgent help.'),
    h('p', {}, 'Cronly reminders use your own account only after you agree. Only encrypted practice alerts and scheduling details leave this device.'),
    h('details', {}, h('summary', {}, 'What leaves this device and how to stop'), ...statement.sends.map(s => h('dl', {},
      ...Object.entries(s).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)])))),
    h('h2', {}, 'Set up your own Cronly job'),
    note('In Cronly, create the action and job below with the same name. Link your DBA account and approve the job’s SubEtha publish permission for only this private topic. The app checks the saved definitions and never changes them.'),
    h('a', { class: 'btn', href: `${SERVICES.cronly}/app.html`, target: '_blank', rel: 'noopener noreferrer' }, 'Open my Cronly account'),
    h('label', {}, 'Dedicated Cronly job name', job), h('details', {}, h('summary', {}, 'Settings to enter in Cronly'), definitions),
    note('DBA sign-in here replaces this app’s earlier device permission. Local background alerts are turned off for review. Reconnect those receiving routes afterwards and remove old endpoints in SubEtha to stop their rent.'),
    note('DBA permission limits are ten cents per month for each of the three permission groups. Setup and status reads cost credit. Each reviewed scheduling, execution or cancellation operation is limited to one cent here. DBA and SubEtha have their own fees.'),
    h('label', {}, trusted, ' I reviewed the dedicated job and its SubEtha topic permission.'),
    h('label', {}, consent, ' I agree to these Cronly and DBA reminder requests.'), connect,
    h('h2', {}, 'Prepare a practice reminder'), routes.length ? h('label', {}, 'Person and verified route', route)
      : note('Set up and verify a sending alert route with your paired person first.'),
    h('label', {}, 'Reminder time on this device', at), quote, price, schedule, status,
    button('Stop all app sharing', () => { sharing.stopAll(); }, '', 'reminder-stop'),
    note('Stop sharing clears this page’s connection. A scheduled service reminder can still run. Reopen this page, agree again, sign in to its saved account and job, then check or cancel it. Cancellation may be too late once dispatch begins.'),
    h('h2', {}, 'Saved reminders'), ledger, link('Set up a paired alert route', '#/'));
  if (!active) return;
  const invalidate = () => { selection++; connectionController?.abort(); disconnectReminders(); connected = false; draft = null; price.textContent = ''; };
  job.addEventListener('input', () => { invalidate(); showDefinitions(); });
  for (const input of [route, at]) input.addEventListener('input', () => { selection++; draft = null; price.textContent = ''; });
  const unsubscribe = sharing.subscribe(state => { if (state.stopped || state.revision !== revision) { invalidate(); if (active) status.textContent = 'Sharing is stopped. Scheduled reminders may still run. Reopen this page to check or cancel them.'; } });
  onLeave(() => { active = false; controller.abort(); disconnectReminders(); frameBox.remove(); unsubscribe(); });
  await refresh();
}
