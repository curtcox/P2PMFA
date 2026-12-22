/** Explicit encrypted-note publishing; opening keys are used locally and never persisted here. */
import { SERVICES, audience } from '../services.js';
import { MAX_KEY_BYTES } from '../evidence.js';
import { MAX_PUBLISH_BYTES } from '../evidence-publication.js';
import { sharing } from '../sharing.js';
import { DISCLOSURES, FEATURES } from '../disclosures.js';
import { openDbaFrame } from '../providers/dba-frame.js';
import { createHashbinOperation } from '../providers/hashbin-operation.js';
import { createCirclePolicy, circlePracticeGrants, circlePracticeApproval, verifiesCirclePracticeApproval } from '../providers/circle-policy.js';
import { evidenceRecoveryGrants, verifiesEvidenceRecovery } from '../providers/evidence-permissions.js';
import { listEvidencePublications, prepareEvidencePublication, bindEvidenceAccount, claimEvidencePublication, finishEvidencePublication } from '../evidence-publish-storage.js';
import { stopBackgroundAlerts } from '../background-alerts.js';
import { disconnectAllAlertProviders } from '../online-alerts.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

export function evidencePublishScreen() {
  const controller = new AbortController(), signal = controller.signal, revision = sharing.state().revision;
  let active = false, busy = false, intent = null, frame = null, connectedId = null, approving = false, connection = new AbortController();
  const file = h('input', { type: 'file', accept: '.json,application/json', testid: 'publish-notes-file' });
  const key = h('input', { type: 'file', accept: '.json,application/json', testid: 'publish-notes-key' });
  const gate = h('input', { type: 'text', autocomplete: 'off', spellcheck: false, testid: 'publish-notes-gate' });
  const consent = h('input', { type: 'checkbox', testid: 'publish-notes-consent' });
  const grants = h('textarea', { readonly: true, rows: 10, testid: 'publish-notes-grants' });
  const selected = h('p', { class: 'receipt', testid: 'publish-notes-selected' });
  const status = h('p', { role: 'status', testid: 'publish-notes-status' }, 'Off. No file has been sent.');
  const ledger = h('div', { testid: 'publish-notes-ledger' }), frameBox = h('section', { class: 'dba-approval', 'aria-label': 'DBA approval' });
  const clearFiles = () => { file.value = ''; key.value = ''; };
  const invalidate = () => { connection.abort(); frame?.disconnect(); frame = null; connectedId = null; };
  const usable = () => active && !signal.aborted && !document.hidden;
  const agree = () => {
    if (!consent.checked) throw new Error('Read and agree to the encrypted-file sharing details first.');
    sharing.allow(FEATURES.evidencePublish, 'own-account', revision);
  };
  const adapter = client => createHashbinOperation({ purpose: 'evidence', request: (url, options) => client.request(url, options) });
  const policy = client => createCirclePolicy({ feature: FEATURES.evidencePublish, request: (url, options) => client.request(url, options) });
  const update = () => {
    for (const field of [file, key, gate, consent]) field.disabled = busy || signal.aborted;
    for (const el of document.querySelectorAll('[data-publish-notes-action]')) el.disabled = busy || signal.aborted;
    signIn.disabled ||= !intent || intent.state !== 'prepared' || !consent.checked;
    publish.disabled ||= !frame || connectedId !== intent?.id || intent?.state !== 'prepared' || !consent.checked;
  };
  function action(label, id, work) {
    const el = button(label, async () => {
      if (!usable() || busy) return;
      busy = true; update();
      try { await work(); }
      catch (error) {
        if (active && !signal.aborted) status.textContent = `${error.message || 'This action could not be confirmed.'}${intent?.state === 'unconfirmed' ? ' An attempted upload may already have arrived. Use its saved receipt; do not upload again.' : ''}`;
      } finally {
        busy = false;
        if (active && !signal.aborted) { await refresh().catch(() => { status.textContent = 'The saved publishing list could not be opened.'; }); update(); }
      }
    }, '', id);
    el.dataset.publishNotesAction = ''; return el;
  }
  const select = row => {
    invalidate(); clearFiles(); intent = { ...row }; gate.value = row.gate;
    selected.textContent = `Encrypted file address: ${row.cid}`;
    grants.value = JSON.stringify(circlePracticeApproval(row), null, 2);
  };
  async function refresh() {
    const rows = await listEvidencePublications();
    if (!usable()) return;
    ledger.replaceChildren(...rows.map(row => h('section', { 'data-publication-id': row.id }, h('h3', {}, 'Encrypted file'),
      h('p', { class: 'receipt' }, `File address: ${row.cid}`),
      note(row.state === 'stored' ? 'Exact encrypted bytes and original publishing charge confirmed.' : row.state === 'prepared' ? 'Prepared on this device. Not sent.' : 'Unconfirmed. Do not upload again. Check the original receipt.'),
      row.state === 'prepared' && action('Select this saved encrypted file', `publish-notes-select-${row.id}`, async () => { select(row); }),
      row.state === 'unconfirmed' && action('Connect to check this saved file', 'publish-notes-recovery-connect', async () => { agree(); await connect(row, true); }),
      row.state === 'unconfirmed' && action('Check the saved receipt without uploading', 'publish-notes-reconcile', async () => {
        agree(); if (!frame || connectedId !== row.id) throw new Error('Connect this file’s original account first.');
        const combined = AbortSignal.any([signal, connection.signal]);
        const result = await adapter(frame).reconcile(row, { signal: combined });
        await finishEvidencePublication(row.id, result, revision, combined);
        if (usable()) status.textContent = result.outcome === 'stored' ? 'Encrypted bytes and original charge confirmed. Nothing was uploaded again.' : 'Still unconfirmed. Do not upload again. Keep the encrypted file and use another way to share it.';
      }),
      row.state === 'stored' && [note(`Original publishing charge: ${row.costCents === 0 ? 'no charge' : 'one cent'}. This proof is saved on this device.`),
        h('a', { class: 'btn', href: `${SERVICES.content}/${row.cid}`, target: '_blank', rel: 'noopener noreferrer', testid: 'publish-notes-address' }, 'Open the encrypted file address'),
        note('Give this address to the person you choose. Give the opening key another way. The address alone does not open the notes.')])));
    update();
  }
  async function connect(row, recovery = false) {
    const prepared = { ...row }; invalidate(); connection = new AbortController();
    const combined = AbortSignal.any([signal, connection.signal]);
    const current = () => usable() && !combined.aborted && consent.checked && (recovery || intent?.id === prepared.id && gate.value.trim() === prepared.gate);
    await stopBackgroundAlerts(); disconnectAllAlertProviders();
    combined.throwIfAborted(); if (!current()) return;
    document.body.append(frameBox); approving = true;
    let client;
    try {
      client = await sharing.run(FEATURES.evidencePublish, ({ signal: consentSignal }) => openDbaFrame(frameBox,
        recovery ? evidenceRecoveryGrants(prepared) : circlePracticeGrants(prepared), {
          signal: AbortSignal.any([combined, consentSignal]), audience: audience('hashbin'), requestTimeout: 310000,
          ...(recovery ? {} : { circlePolicyGate: prepared.gate }),
          validateConnection: value => recovery ? verifiesEvidenceRecovery(value, prepared) : verifiesCirclePracticeApproval(value, prepared),
        }));
      approving = false;
      if (!current()) { client.disconnect(); return; }
      const checked = recovery ? null : await policy(client).check(prepared.gate, null, { signal: combined });
      const account = await adapter(client).inspect(prepared, { signal: combined });
      if (!current()) { client.disconnect(); return; }
      const bound = await bindEvidenceAccount(prepared.id, account.accountId, revision, combined, checked);
      if (!current()) { client.disconnect(); return; }
      frame = client; connectedId = prepared.id; if (!recovery) intent = bound;
      status.textContent = recovery ? 'Original account connected for read-only recovery. Separately check the receipt.' : 'Account and current circle checked. No file was uploaded by connecting. Review, then choose Publish.';
    } catch (error) { client?.disconnect(); throw error; }
    finally { approving = false; }
  }
  const prepare = action('Check these files and prepare locally', 'publish-notes-prepare', async () => {
    const bundleFile = file.files[0], keyFile = key.files[0], chosenGate = gate.value.trim();
    if (!bundleFile || !keyFile) throw new Error('Choose the encrypted notes file and its matching opening key.');
    if (bundleFile.size > MAX_PUBLISH_BYTES || keyFile.size > MAX_KEY_BYTES) throw new Error('These files are too large for online sharing here. Use the encrypted files offline.');
    clearFiles(); invalidate();
    const [body, openingKey] = await Promise.all([bundleFile.text(), keyFile.text()]);
    signal.throwIfAborted();
    const prepared = await prepareEvidencePublication(body, openingKey, chosenGate, revision, signal);
    if (!usable()) return;
    select(prepared);
    status.textContent = prepared.state === 'prepared' ? 'Matching encrypted file checked locally. The key is not saved here. No file has been sent.'
      : prepared.state === 'stored' ? 'This encrypted file already has a confirmed receipt. Use its saved address.'
        : 'This file already has an unconfirmed request. Use its saved receipt. Do not upload again.';
  });
  const signIn = action('Connect my DBA and HashBin accounts', 'publish-notes-connect', async () => {
    agree(); if (!intent || intent.state !== 'prepared' || intent.gate !== gate.value.trim()) throw new Error('Select or prepare an encrypted file first.');
    await connect(intent);
  });
  const publish = action('Publish this encrypted file with approvals and a wait', 'publish-notes-publish', async () => {
    agree(); if (!frame || connectedId !== intent?.id || intent.gate !== gate.value.trim()) throw new Error('Connect for the selected encrypted file first.');
    if (intent.state !== 'prepared') throw new Error('This file cannot be uploaded again. Check its saved receipt.');
    const prepared = { ...intent }, client = frame, combined = AbortSignal.any([signal, connection.signal]);
    status.textContent = 'Waiting for your DBA circle. Leaving may leave the result unconfirmed. Do not upload again.';
    const result = await adapter(client).publish(prepared, { signal: combined, beforeDispatch: async dispatchSignal => {
      const checked = await policy(client).check(prepared.gate, prepared.circlePolicy, { signal: dispatchSignal });
      if (!usable() || frame !== client || intent?.id !== prepared.id || !consent.checked) throw new Error('Connect again for this encrypted file.');
      await claimEvidencePublication(prepared, revision, checked, dispatchSignal);
      intent = { ...prepared, state: 'unconfirmed' };
    } });
    await finishEvidencePublication(prepared.id, result, revision, combined);
    if (usable()) status.textContent = 'Exact encrypted bytes and original publishing charge confirmed. Keep the opening key separate.';
  });
  const statement = DISCLOSURES.find(item => item.feature === FEATURES.evidencePublish);
  active = mount('Publish encrypted notes', back('#/evidence/export'), h('h1', {}, 'Share an encrypted file address'),
    note('Make and save the encrypted notes and opening key first. This page supports short notes. For longer notes, keep using the encrypted files offline.'),
    link('Save encrypted notes and a separate opening key', '#/evidence/export'),
    h('label', {}, 'Choose the encrypted notes file', file), h('label', {}, 'Choose its opening key to check locally', key),
    note('The key is checked only on this device. It is never uploaded or saved in the publishing list. Keep your original key file safe.'),
    h('label', {}, 'Your DBA circle gate ID', gate), prepare, selected,
    note('First link your DBA account in HashBin. Use an active circle with at least two other approvers and a minimum fifteen-second wait. Each helper must accept.'),
    note('HashBin publishing costs at most one cent for one month. DBA shows separate enrollment and approval fees. Circle-policy reads have a separate one-cent monthly device limit.'),
    h('details', {}, h('summary', {}, 'Add the narrowed grants on DBA’s approval page'),
      note('Copy these grants into DBA’s Edit the grants field. The app refuses broader permissions, owner alternatives, missing waits and changed or unavailable circles.'), grants),
    note(statement.summary), h('details', {}, h('summary', {}, 'What leaves this device and how to stop'),
      ...statement.sends.map(item => h('dl', {}, ...Object.entries(item).flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)])))),
    note('Connecting changes this app’s saved DBA permission and turns off local background alerts. Reconnect those routes afterwards and remove old endpoints in SubEtha to stop their rent.'),
    note('These approvals protect this upload credential. Separately set up an account circle to protect publishing and retention across sign-ins and API keys. Published encrypted copies cannot be recalled.'),
    h('label', {}, consent, ' I agree to these encrypted-file publishing and receipt requests.'), signIn, publish, status,
    button('Stop all app sharing', () => sharing.stopAll(), '', 'publish-notes-stop'),
    h('h2', {}, 'Saved encrypted-file requests'), ledger, link('Set up or review an account circle', '#/account-circle'), link('Open encrypted notes offline', '#/evidence'));
  if (!active) return;
  const changed = () => { invalidate(); intent = null; selected.textContent = ''; grants.value = ''; update(); };
  file.addEventListener('change', changed); key.addEventListener('change', changed); gate.addEventListener('input', changed);
  consent.addEventListener('change', () => { if (!consent.checked) invalidate(); update(); });
  const leave = () => { controller.abort(); invalidate(); clearFiles(); update(); };
  const hide = () => { if (document.hidden && !approving) leave(); };
  const unsubscribe = sharing.subscribe(state => { if (state.revision !== revision || state.stopped) { leave(); status.textContent = 'Sharing is stopped. Reopen this page before connecting again.'; } });
  window.addEventListener('hashchange', leave); document.addEventListener('visibilitychange', hide);
  onLeave(() => { active = false; leave(); frameBox.remove(); unsubscribe(); window.removeEventListener('hashchange', leave); document.removeEventListener('visibilitychange', hide); });
  void refresh().catch(() => { if (usable()) status.textContent = 'The saved publishing list could not be opened.'; });
}
