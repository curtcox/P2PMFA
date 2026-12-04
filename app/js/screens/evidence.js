import { MAX_BUNDLE_BYTES, MAX_KEY_BYTES, openEvidence, sealEvidence } from '../evidence.js';
import { responseText } from '../safety-guides.js';
import { getSetting } from '../store.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

export async function evidenceExportScreen() {
  const record = await getSetting('responseNotes');
  if (!record) return mount('No response notes', back('#/response'), h('h1', {}, 'No notes to save yet'), link('Get help and start notes', '#/response'));
  const error = h('p', { role: 'alert', testid: 'evidence-error' });
  const files = h('div', { testid: 'evidence-files', 'aria-live': 'polite' });
  const urls = [];
  let active = false;
  const make = button('Make an encrypted copy', async () => {
    make.disabled = true;
    error.textContent = '';
    try {
      const sealed = await sealEvidence(responseText(record));
      if (!active) return;
      const name = `p2pmfa-notes-${crypto.randomUUID().slice(0, 8)}`;
      const download = (label, content, suffix, testid) => {
        const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
        urls.push(url);
        return h('a', { href: url, download: `${name}${suffix}.json`, class: 'btn', testid }, label);
      };
      files.replaceChildren(
        h('h2', {}, 'Save both files'),
        download('Save encrypted notes', sealed.bundle, '', 'evidence-download'),
        download('Save the secret opening key', sealed.keyFile, '-key', 'evidence-key-download'),
        note('The matching names help you keep the right files together. Move the opening key to a separate safe place after saving.'),
        h('h2', {}, 'Share only with someone you choose'),
        h('p', {}, 'Send the encrypted notes first. Give the opening key another way, such as in person or on a call you made to a number you already know.'),
        note('The other person can open both files with “Open encrypted notes” in this app. They do not need to pair with you. Nothing is uploaded here.'));
      files.scrollIntoView({ block: 'nearest' });
    } catch {
      if (!active) return;
      error.textContent = 'The encrypted copy was not made. Your original notes are still here. Please try again.';
      make.disabled = false;
    }
  }, 'primary', 'evidence-make');
  active = mount('Save encrypted notes', back('#/response'), h('h1', {}, 'Save an encrypted copy of my notes'),
    h('p', {}, 'Make two files: encrypted notes and a secret opening key. Anyone with both can read the notes. Keep the key apart from the encrypted notes.'),
    note('If you lose the opening key, we cannot open the copy for you. Downloads and backups may keep both files. Deleting notes here does not delete those files.'),
    note('This protects the exported copy. Your original notes are still readable in this browser.'),
    h('div', { class: 'no-print' }, make, error, files, link('Publish an encrypted file address', '#/evidence/publish', '', 'evidence-publish-link'), link('Open encrypted notes', '#/evidence', '', 'evidence-open-link')));
  if (active) onLeave(() => { active = false; urls.forEach((url) => URL.revokeObjectURL(url)); });
}

export function evidenceOpenScreen() {
  let active = false;
  let sequence = 0;
  const output = h('div', { testid: 'evidence-output' });
  const error = h('p', { role: 'alert', testid: 'evidence-error' });
  const reset = () => { sequence++; output.replaceChildren(); error.textContent = ''; open.disabled = false; };
  const file = (label, testid) => h('label', {}, label, h('input', { type: 'file', accept: '.json,application/json', testid, onchange: reset }));
  const bundleLabel = file('Choose the encrypted notes file', 'evidence-bundle');
  const keyLabel = file('Choose its opening key file', 'evidence-key');
  const clear = () => {
    reset();
    bundleLabel.querySelector('input').value = '';
    keyLabel.querySelector('input').value = '';
  };
  const open = button('Open these notes', async () => {
    reset();
    const current = sequence;
    const bundle = bundleLabel.querySelector('input').files[0];
    const key = keyLabel.querySelector('input').files[0];
    if (!bundle || !key) { error.textContent = 'Choose both the encrypted notes file and its opening key file.'; return; }
    if (bundle.size > MAX_BUNDLE_BYTES || key.size > MAX_KEY_BYTES) { error.textContent = 'One of these files is too large. Choose files saved by this app.'; return; }
    open.disabled = true;
    try {
      const text = await openEvidence(await bundle.text(), await key.text());
      if (!active || sequence !== current) return;
      output.replaceChildren(h('h2', {}, 'Opened notes'),
        note('These notes are shown only until you leave or close this screen. They do not replace any notes saved on this device. Encryption does not prove who wrote them or whether they are true.'),
        h('p', { class: 'evidence-notes', testid: 'evidence-plaintext' }, text));
    } catch {
      if (active && sequence === current) error.textContent = 'These notes could not be opened. Check that you chose the matching files and that neither file has changed.';
    } finally {
      if (active && sequence === current) open.disabled = false;
    }
  }, 'primary', 'evidence-open');
  active = mount('Open encrypted notes', back(), h('h1', {}, 'Open encrypted notes'),
    h('p', {}, 'Choose the two files the sender gave you. They are opened on this device. Nothing is uploaded.'),
    note('Only open notes you meant to receive. Anyone who can see this screen can read the opened notes.'),
    h('div', { class: 'no-print' }, bundleLabel, keyLabel, open, error,
      button('Close these notes and clear the selected files', clear, 'quiet', 'evidence-close')), output);
  if (active) onLeave(() => { active = false; clear(); });
}
