/** Own-session draft import, explicit attachment consent and separate release review. */
import { SERVICES } from '../services.js';
import { sharing } from '../sharing.js';
import { FEATURES } from '../disclosures.js';
import { accountCirclePermissions, connectAccountCircle, replaceDbaPermission } from '../hashbin-session.js';
import { listAccountCircles, importAccountCircle, saveBindingView, claimBindingActivation, saveBindingReview, claimBindingCheck, finishBindingCheck } from '../account-circle-storage.js';
import { back, h, link, mount, note, formatDate } from '../ui.js';
import { lockPage, pageActions, watchFilePage } from './page-session.js';
import { approvalBox, statementFor, stopSharingButton, whatLeaves } from './sharing-parts.js';

export function accountCircleScreen() {
  const controller = new AbortController(), revision = sharing.state().revision;
  let active = false, row = null, frame = null, mode = null, approving = false, connection = new AbortController();
  const file = h('input', { type: 'file', accept: '.json,application/json', testid: 'binding-file' });
  const input = h('textarea', { rows: 8, maxlength: 4096, testid: 'binding-draft', 'aria-label': 'Public HashBin setup draft' });
  const consent = h('input', { type: 'checkbox', testid: 'binding-consent' });
  const grants = h('textarea', { readonly: true, rows: 10, testid: 'binding-grants', 'aria-label': 'Exact DBA permissions' });
  const selected = h('section', { testid: 'binding-selected' }), ledger = h('div', { testid: 'binding-ledger' });
  const status = h('p', { role: 'status', testid: 'binding-status' }, 'Off. Importing a draft stays on this device.');
  const frameBox = approvalBox();
  const usable = () => active && !controller.signal.aborted && !document.hidden;
  const clear = () => { input.value = ''; file.value = ''; };
  const invalidate = () => { connection.abort(); frame?.disconnect(); frame = null; mode = null; };
  const agree = () => {
    if (!consent.checked) throw new Error('Read and agree to the account-circle sharing details first.');
    sharing.allow(FEATURES.accountCircle, 'own-account', revision);
  };
  const combined = () => AbortSignal.any([controller.signal, connection.signal]);
  function draw() {
    selected.replaceChildren();
    if (!row) return;
    const s = row.setup, b = row.view?.binding, p = row.review;
    selected.append(h('h2', {}, 'Selected account circle'), h('dl', {}, ...Object.entries({ 'HashBin account': s.account_id, 'Original DBA account': s.dba_account,
      'Original DBA issuer': s.issuer, 'Circle gate': s.gate, 'Binding ID': s.binding, 'Initial DBA fee': `$${(s.price_microdollars / 1000000).toFixed(6)}`,
      'Protected actions': 'Publishing and retention extension' }).flatMap(([k, v]) => [h('dt', {}, k), h('dd', { class: 'receipt' }, v)])),
      note(b ? `HashBin saved state: ${b.state}. Read on ${formatDate(row.checked || row.reviewed)}. This is a saved snapshot.` : row.attempted ? 'Activation unconfirmed. Do not turn it on again. Review original status.' : 'Imported locally. Protection has not been turned on here.'));
    if (row.policy) selected.append(note(`Reviewed circle: ${row.policy.n} approvers and a wait of ${row.policy.minWaitS} seconds. A fresh check is required before activation.`));
    if (p) {
      const r = p.release;
      selected.append(note(`Original DBA status: ${p.binding.state}, checked ${formatDate(p.checked_at)}. This review does not update HashBin.`));
      selected.append(note(r ? r.status === 'announcing' ? 'Removal is waiting for its announcement. No release time is confirmed.' :
        `Removal announced ${formatDate(r.announced_at)}. Earliest release: ${formatDate(r.effective_at)}. Keep protection until original status confirms release.` :
        p.binding.state === 'released' ? b?.state === 'released' ? 'Original DBA release and HashBin saved release are confirmed in these snapshots.' :
          'Original DBA release is confirmed in this saved review. Separately update HashBin.' : 'No release of this binding was pending at this check.'));
      if (r?.delivery_failed) selected.append(note('Some announcement delivery was not confirmed. Review this in DBA.'));
    }
    if (row.check) selected.append(note('A saved HashBin update is unconfirmed. Connect to review its saved state; do not repeat the update.'));
  }
  function update() {
    lockPage([file, input, consent], isBusy() || controller.signal.aborted);
    setupConnect.disabled ||= !row || row.attempted || !consent.checked;
    activate.disabled ||= !frame || mode !== 'setup' || !row || row.attempted || !consent.checked;
    reviewConnect.disabled ||= !row || !consent.checked;
    review.disabled ||= !frame || !row?.view?.binding || !consent.checked;
    checkConnect.disabled ||= !row?.review || !row?.view?.binding || row.check || row.view.binding.state === 'released' || !consent.checked;
    check.disabled ||= !frame || mode !== 'check' || !row?.review || row.check || !consent.checked;
    draw();
  }
  const { action, isBusy } = pageActions({
    ready: usable, started: update,
    failed(error) { if (usable()) status.textContent = error.message || 'This action was not confirmed. Keep protection in place.'; },
    async settled() {
      if (!usable()) return;
      await refresh().catch(() => { status.textContent = 'The saved binding list could not be opened.'; });
      update();
    },
  });
  async function refresh() {
    const rows = await listAccountCircles(); if (!usable()) return;
    if (row) row = rows.find(r => r.setup.binding === row.setup.binding) || row;
    ledger.replaceChildren(...rows.map(saved => h('section', {}, h('h3', {}, saved.setup.account_id),
      note(`Gate: ${saved.setup.gate}. ${saved.view?.binding?.state || (saved.attempted ? 'Unconfirmed activation' : 'Imported, not activated')}. Saved on this device.`),
      action('Select this saved account circle', `binding-select-${saved.setup.binding}`, async () => { invalidate(); clear(); row = saved; grants.value = ''; }))));
  }
  async function connect(chosenMode) {
    agree(); const setup = row.setup; invalidate(); connection = new AbortController(); const signal = combined();
    const current = () => usable() && !signal.aborted && consent.checked && row?.setup.binding === setup.binding;
    await replaceDbaPermission(); signal.throwIfAborted(); if (!current()) return;
    grants.value = accountCirclePermissions(setup, chosenMode);
    document.body.append(frameBox); approving = true; let client;
    try {
      client = await connectAccountCircle(frameBox, setup, chosenMode, { signal });
      approving = false; if (!current()) { client.disconnect(); return; }
      const result = await client.call(setup, 'saved', { signal, previous: row.view?.binding });
      const checked = chosenMode === 'setup' ? await client.checkCircle(setup.gate, null, { signal }) : null;
      if (!current()) { client.disconnect(); return; }
      row = await saveBindingView(setup, result.view, revision, signal, checked);
      // A lost status-update reply may be recovered by a strictly newer saved server check.
      if (row.check && row.view.binding?.checked_at >= row.check.started) row = await finishBindingCheck(setup, row.check, result.view, revision, signal);
      if (!current()) { client.disconnect(); return; }
      frame = client; mode = chosenMode;
      status.textContent = chosenMode === 'setup' ? 'Exact draft and live circle checked. Connecting did not turn on protection. Review, then choose Turn on.' :
        chosenMode === 'check' ? 'Connected for one separate HashBin status update. Nothing has been changed by connecting.' : 'Connected for read-only review. No release or update permission was requested.';
    } catch (error) { client?.disconnect(); throw error; } finally { approving = false; }
  }
  const load = action('Save this setup draft on this device', 'binding-import', async () => {
    const chosen = file.files[0]; if (chosen?.size > 4096) throw new Error('Choose the short public setup draft from HashBin.');
    const pasted = input.value; clear(); invalidate();
    const text = chosen ? await chosen.text() : pasted;
    if (!usable()) return;
    row = await importAccountCircle(JSON.parse(text), { signal: controller.signal, allowLocal: ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) });
    status.textContent = 'Draft saved locally. Review the account, gate, fee and sharing details before connecting.';
  });
  const setupConnect = action('Connect to review setup', 'binding-connect', () => connect('setup'));
  const activate = action('Turn on this account circle', 'binding-activate', async () => {
    agree(); if (!row || row.attempted || !frame || mode !== 'setup') throw new Error('Use an unattempted saved draft and connect for setup first.');
    const setup = row.setup, client = frame, signal = combined();
    const before = await client.call(setup, 'saved', { signal, previous: row.view?.binding });
    row = await saveBindingView(setup, before.view, revision, signal);
    const checked = await client.checkCircle(setup.gate, row.policy, { signal });
    const result = await client.call(setup, 'activate', { signal, beforeDispatch: async dispatchSignal => {
      if (!usable() || !consent.checked || frame !== client) throw new Error('Connect again before turning on protection.');
      row = await claimBindingActivation(setup, checked, revision, dispatchSignal);
      status.textContent = 'Activation requested. If interrupted, review original status; do not turn it on again.';
    } });
    row = await saveBindingView(setup, result.view, revision, signal);
    const readback = await client.call(setup, 'saved', { signal, previous: row.view.binding });
    row = await saveBindingView(setup, readback.view, revision, signal); invalidate();
    status.textContent = 'HashBin confirmed active protection for publishing and retention extension. The proof is saved on this device.';
  });
  const reviewConnect = action('Connect for read-only review or recovery', 'binding-review-connect', () => connect('review'));
  const review = action('Review original release timing', 'binding-review', async () => {
    agree(); const signal = combined(), started = Date.now();
    const result = await frame.call(row.setup, 'review', { signal, previous: row.view.binding });
    row = await saveBindingReview(row.setup, result, revision, signal, started);
    status.textContent = 'Original release status saved. HashBin enforcement was not changed. This is a snapshot, not a live timer.';
  });
  const checkConnect = action('Connect for one HashBin status update', 'binding-check-connect', () => connect('check'));
  const check = action('Update HashBin from original DBA status', 'binding-check', async () => {
    agree(); if (mode !== 'check' || row.check) throw new Error('Connect for a separate update first.');
    const setup = row.setup, client = frame, signal = combined(); let claim;
    const result = await client.call(setup, 'check', { signal, previous: row.view.binding, beforeDispatch: async s => {
      if (!usable() || !consent.checked || frame !== client) throw new Error('Connect again before updating.');
      claim = await claimBindingCheck(setup, revision, s); row = { ...row, check: claim };
    } });
    row = await finishBindingCheck(setup, claim, result.view, revision, signal); invalidate();
    status.textContent = `HashBin saved state confirmed: ${row.view.binding.state}. Stopping app sharing does not remove active protection.`;
  });
  active = mount('Account circle', back(), h('h1', {}, 'Protect a HashBin account with your circle'),
    note('Local test checkpoint only. Prepare a public draft using your account’s own sign-in in HashBin. Then import it here. No protection is turned on by importing or connecting.'),
    h('a', { class: 'btn', href: `${SERVICES.hashbin}/circle.html`, target: '_blank', rel: 'noopener noreferrer' }, 'Prepare or find my HashBin draft'),
    h('label', {}, 'Choose the public setup file', file), h('label', {}, 'Or paste the public setup draft', input), load, selected,
    note('This protects publishing and retention extension across account sign-ins and API keys. It does not protect other spending or other accounts. Review the original accounts carefully.'),
    note('Removal requires an announced full day in the original DBA circle. Stop sharing does not remove protection. This app cannot request, cancel or approve release, or shorten the wait.'),
    h('a', { class: 'btn', href: `${SERVICES.dba}/app.html#circle`, target: '_blank', rel: 'noopener noreferrer' }, 'Open my original DBA circle dashboard'),
    note('Connecting replaces this app’s DBA permission and stops local background alerts. Reconnect alert routes afterwards; remove old SubEtha endpoints to stop their rent.'),
    note(statementFor(FEATURES.accountCircle).summary), whatLeaves(FEATURES.accountCircle, { summary: false }),
    h('label', {}, consent, ' I agree to these account-circle requests and the displayed fees.'),
    h('details', {}, h('summary', {}, 'Exact permissions to review in DBA'), grants), setupConnect, activate, reviewConnect, review, checkConnect, check,
    status, stopSharingButton('binding-stop'), h('h2', {}, 'Saved account circles'), ledger,
    link('Practice with approvals and waits', '#/practice-publish'));
  if (!active) return;
  const changed = () => { invalidate(); row = null; grants.value = ''; update(); };
  file.addEventListener('change', changed); input.addEventListener('input', changed);
  watchFilePage({ controller, revision, consent, status, invalidate, clear, update, approving: () => approving, closed() { active = false; frameBox.remove(); } });
  update(); void refresh().catch(() => { if (usable()) status.textContent = 'Saved account circles could not be opened.'; });
}
