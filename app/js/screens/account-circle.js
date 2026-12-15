/** Own-session draft import, explicit attachment consent and separate release review. */
import { SERVICES, audience } from '../services.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES } from '../disclosures.js';
import { FEATURE, bindingGrants, verifiesBindingConnection, createAccountCircle } from '../providers/account-circle.js';
import { createCirclePolicy } from '../providers/circle-policy.js';
import { openDbaFrame } from '../providers/dba-frame.js';
import { listAccountCircles, importAccountCircle, saveBindingView, claimBindingActivation, saveBindingReview, claimBindingCheck, finishBindingCheck } from '../account-circle-storage.js';
import { stopBackgroundAlerts } from '../background-alerts.js';
import { disconnectAllAlertProviders } from '../online-alerts.js';
import { back, button, h, link, mount, note, onLeave, formatDate } from '../ui.js';

export function accountCircleScreen() {
  const controller = new AbortController(), revision = sharing.state().revision;
  let active = false, busy = false, row = null, frame = null, mode = null, approving = false, connection = new AbortController();
  const file = h('input', { type: 'file', accept: '.json,application/json', testid: 'binding-file' });
  const input = h('textarea', { rows: 8, maxlength: 4096, testid: 'binding-draft', 'aria-label': 'Public HashBin setup draft' });
  const consent = h('input', { type: 'checkbox', testid: 'binding-consent' });
  const grants = h('textarea', { readonly: true, rows: 10, testid: 'binding-grants', 'aria-label': 'Exact DBA permissions' });
  const selected = h('section', { testid: 'binding-selected' }), ledger = h('div', { testid: 'binding-ledger' });
  const status = h('p', { role: 'status', testid: 'binding-status' }, 'Off. Importing a draft stays on this device.');
  const frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  const usable = () => active && !controller.signal.aborted && !document.hidden;
  const clear = () => { input.value = ''; file.value = ''; };
  const invalidate = () => { connection.abort(); frame?.disconnect(); frame = null; mode = null; };
  const agree = () => {
    if (!consent.checked) throw new Error('Read and agree to the account-circle sharing details first.');
    sharing.allow(FEATURE, 'own-account', revision);
  };
  const combined = () => AbortSignal.any([controller.signal, connection.signal]);
  const api = client => createAccountCircle({ request: (url, options) => client.request(url, options) });
  const policy = client => createCirclePolicy({ feature: FEATURE, request: (url, options) => client.request(url, options) });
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
    for (const el of [file, input, consent, ...document.querySelectorAll('[data-binding-action]')]) el.disabled = busy || controller.signal.aborted;
    setupConnect.disabled ||= !row || row.attempted || !consent.checked;
    activate.disabled ||= !frame || mode !== 'setup' || !row || row.attempted || !consent.checked;
    reviewConnect.disabled ||= !row || !consent.checked;
    review.disabled ||= !frame || !row?.view?.binding || !consent.checked;
    checkConnect.disabled ||= !row?.review || !row?.view?.binding || row.check || row.view.binding.state === 'released' || !consent.checked;
    check.disabled ||= !frame || mode !== 'check' || !row?.review || row.check || !consent.checked;
    draw();
  }
  function action(label, id, work) {
    const el = button(label, async () => {
      if (!usable() || busy) return;
      busy = true; update();
      try { await work(); }
      catch (error) { if (usable()) status.textContent = error.message || 'This action was not confirmed. Keep protection in place.'; }
      finally {
        busy = false;
        if (usable()) { await refresh().catch(() => { status.textContent = 'The saved binding list could not be opened.'; }); update(); }
      }
    }, '', id); el.dataset.bindingAction = ''; return el;
  }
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
    await stopBackgroundAlerts(); disconnectAllAlertProviders(); signal.throwIfAborted(); if (!current()) return;
    const requested = bindingGrants(setup, chosenMode);
    grants.value = JSON.stringify(requested.map(({ audience: _a, ...g }) => g), null, 2);
    document.body.append(frameBox); approving = true; let client;
    try {
      client = await sharing.run(FEATURE, ({ signal: consentSignal }) => openDbaFrame(frameBox, requested, { signal: AbortSignal.any([signal, consentSignal]),
        audience: audience('hashbin'), requestTimeout: 310000, ...(chosenMode === 'setup' ? { circlePolicyGate: setup.gate } : {}),
        validateConnection: value => verifiesBindingConnection(value, setup, chosenMode) }));
      approving = false; if (!current()) { client.disconnect(); return; }
      const result = await api(client).call(setup, 'saved', { signal, previous: row.view?.binding });
      const checked = chosenMode === 'setup' ? await policy(client).check(setup.gate, null, { signal }) : null;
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
    const before = await api(client).call(setup, 'saved', { signal, previous: row.view?.binding });
    row = await saveBindingView(setup, before.view, revision, signal);
    const checked = await policy(client).check(setup.gate, row.policy, { signal });
    const result = await api(client).call(setup, 'activate', { signal, beforeDispatch: async dispatchSignal => {
      if (!usable() || !consent.checked || frame !== client) throw new Error('Connect again before turning on protection.');
      row = await claimBindingActivation(setup, checked, revision, dispatchSignal);
      status.textContent = 'Activation requested. If interrupted, review original status; do not turn it on again.';
    } });
    row = await saveBindingView(setup, result.view, revision, signal);
    const readback = await api(client).call(setup, 'saved', { signal, previous: row.view.binding });
    row = await saveBindingView(setup, readback.view, revision, signal); invalidate();
    status.textContent = 'HashBin confirmed active protection for publishing and retention extension. The proof is saved on this device.';
  });
  const reviewConnect = action('Connect for read-only review or recovery', 'binding-review-connect', () => connect('review'));
  const review = action('Review original release timing', 'binding-review', async () => {
    agree(); const signal = combined(), started = Date.now();
    const result = await api(frame).call(row.setup, 'review', { signal, previous: row.view.binding });
    row = await saveBindingReview(row.setup, result, revision, signal, started);
    status.textContent = 'Original release status saved. HashBin enforcement was not changed. This is a snapshot, not a live timer.';
  });
  const checkConnect = action('Connect for one HashBin status update', 'binding-check-connect', () => connect('check'));
  const check = action('Update HashBin from original DBA status', 'binding-check', async () => {
    agree(); if (mode !== 'check' || row.check) throw new Error('Connect for a separate update first.');
    const setup = row.setup, client = frame, signal = combined(); let claim;
    const result = await api(client).call(setup, 'check', { signal, previous: row.view.binding, beforeDispatch: async s => {
      if (!usable() || !consent.checked || frame !== client) throw new Error('Connect again before updating.');
      claim = await claimBindingCheck(setup, revision, s); row = { ...row, check: claim };
    } });
    row = await finishBindingCheck(setup, claim, result.view, revision, signal); invalidate();
    status.textContent = `HashBin saved state confirmed: ${row.view.binding.state}. Stopping app sharing does not remove active protection.`;
  });
  const statement = DISCLOSURES.find(s => s.feature === FEATURE);
  active = mount('Account circle', back(), h('h1', {}, 'Protect a HashBin account with your circle'),
    note('Local test checkpoint only. Prepare a public draft using your account’s own sign-in in HashBin. Then import it here. No protection is turned on by importing or connecting.'),
    h('a', { class: 'btn', href: `${SERVICES.hashbin}/circle.html`, target: '_blank', rel: 'noopener noreferrer' }, 'Prepare or find my HashBin draft'),
    h('label', {}, 'Choose the public setup file', file), h('label', {}, 'Or paste the public setup draft', input), load, selected,
    note('This protects publishing and retention extension across account sign-ins and API keys. It does not protect other spending or other accounts. Review the original accounts carefully.'),
    note('Removal requires an announced full day in the original DBA circle. Stop sharing does not remove protection. This app cannot request, cancel or approve release, or shorten the wait.'),
    h('a', { class: 'btn', href: `${SERVICES.dba}/app.html#circle`, target: '_blank', rel: 'noopener noreferrer' }, 'Open my original DBA circle dashboard'),
    note('Connecting replaces this app’s DBA permission and stops local background alerts. Reconnect alert routes afterwards; remove old SubEtha endpoints to stop their rent.'),
    note(statement.summary), h('details', {}, h('summary', {}, 'What leaves this device and how to stop'),
      ...statement.sends.map(s => h('dl', {}, ...Object.entries(s).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])))),
    h('label', {}, consent, ' I agree to these account-circle requests and the displayed fees.'),
    h('details', {}, h('summary', {}, 'Exact permissions to review in DBA'), grants), setupConnect, activate, reviewConnect, review, checkConnect, check,
    status, button('Stop all app sharing', () => sharing.stopAll(), '', 'binding-stop'), h('h2', {}, 'Saved account circles'), ledger,
    link('Practice with approvals and waits', '#/practice-publish'));
  if (!active) return;
  const changed = () => { invalidate(); row = null; grants.value = ''; update(); };
  file.addEventListener('change', changed); input.addEventListener('input', changed);
  consent.addEventListener('change', () => { if (!consent.checked) invalidate(); update(); });
  const leave = () => { controller.abort(); invalidate(); clear(); update(); };
  const hide = () => { if (document.hidden && !approving) leave(); };
  const unsubscribe = sharing.subscribe(s => { if (s.revision !== revision || s.stopped) { leave(); status.textContent = 'Sharing is stopped. Reopen this page before connecting again.'; } });
  window.addEventListener('hashchange', leave); document.addEventListener('visibilitychange', hide);
  onLeave(() => { active = false; leave(); frameBox.remove(); unsubscribe(); window.removeEventListener('hashchange', leave); document.removeEventListener('visibilitychange', hide); });
  update(); void refresh().catch(() => { if (usable()) status.textContent = 'Saved account circles could not be opened.'; });
}
