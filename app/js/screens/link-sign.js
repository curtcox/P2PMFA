/** FK2: make a signed-link proof for one paired person, or verify one on this device. See spec/link-v1.md. */
import { fromHex } from '../core/bytes.js';
import { validLinkCid } from '../core/link-check.js';
import { decodeLinkToken, linkStatus, openLink, sealLink } from '../core/link-sign.js';
import { buildSignCallbackUrl, takePendingSignCallback } from '../link-callback.js';
import { parseSignedLinkRoute } from '../link-check-input.js';
import { listPairs } from '../store.js';
import { TRUST, back, button, formatDate, h, link, mount, note, onLeave } from '../ui.js';

const signable = pair => Boolean(pair.presence?.binding && pair.presence.privateKey && pair.presence.peerKey);
const outgoing = pair => pair.role === 'a' ? 'a2b' : 'b2a';
const incoming = pair => pair.role === 'a' ? 'b2a' : 'a2b';
const context = (pair, direction) => ({ pairId: fromHex(pair.id), epoch: pair.presence.epoch, direction });
const now = () => Math.floor(Date.now() / 1000);
const notApproval = () => note('This only says who shared the document address. It does not mean the document is safe. It never approves a payment.');

/** Screen contents clear when the page is hidden or left, like the document check. */
function view(title) {
  const root = h('section', { class: 'link-check' }), hash = location.hash;
  let active = mount(title, back('#/'), root);
  const live = () => active && !document.hidden && location.hash === hash;
  const draw = (...nodes) => { if (live()) root.replaceChildren(...nodes.filter(Boolean)); };
  const hide = () => { if (!document.hidden) return; active = false; root.replaceChildren(h('h1', {}, 'This screen is closed'), link('Start again', hash)); };
  document.addEventListener('visibilitychange', hide);
  onLeave(() => { active = false; root.replaceChildren(); document.removeEventListener('visibilitychange', hide); });
  return { draw, live };
}

function problem(error) { return mount('Signed link', back(), h('h1', {}, 'This link could not be used'), note(error.message)); }

export async function signLinkScreen() {
  let callback = takePendingSignCallback(location.hash);
  let parsed;
  try { parsed = parseSignedLinkRoute(location.hash); } catch (error) { callback = null; return problem(error); }
  const requested = location.hash, pairs = (await listPairs()).filter(signable);
  if (location.hash !== requested) { callback = null; return; }
  const v = view('Sign a shared link');
  const clearCallback = () => { callback = null; };
  const hideCallback = () => { if (document.hidden) clearCallback(); };
  document.addEventListener('visibilitychange', hideCallback);
  onLeave(() => { clearCallback(); document.removeEventListener('visibilitychange', hideCallback); });
  const returnWith = result => {
    if (!callback || !v.live()) return;
    const target = buildSignCallbackUrl(callback, location.origin, result);
    clearCallback();
    location.assign(target);
  };
  const cancelButton = (label) => callback && button(label, () => returnWith({ cancelled: true }), '', 'sign-return-cancel');
  const input = h('input', { type: 'text', value: parsed.cid, maxlength: '94', autocomplete: 'off', spellcheck: 'false', testid: 'sign-cid' });
  const select = h('select', { testid: 'sign-pair' }, h('option', { value: '' }, 'Choose who you are sharing it with'), ...pairs.map(pair => h('option', { value: pair.id }, pair.name)));
  const error = h('p', { role: 'alert', testid: 'sign-error' });
  v.draw(h('h1', {}, 'Make a proof that you shared this document'),
    note('Only the person you choose can check this proof, on their own device. Nothing is sent from here.'),
    callback && note(`Opened from ${callback.origin}. Nothing is returned until you choose.`),
    h('label', {}, 'Document address (CID)', input), h('label', {}, 'Who are you sharing it with?', select),
    !pairs.length && note('First set up signed checks with that person. Open their name, then “Set up signed checks”.'),
    error, button('Review', () => {
      if (!v.live()) return;
      const pair = pairs.find(row => row.id === select.value), cid = input.value;
      if (!validLinkCid(cid)) { error.textContent = 'Use the complete document address (CID).'; return; }
      if (!pair) { error.textContent = 'Choose someone you set up signed checks with.'; return; }
      v.draw(h('h1', {}, `Did you share this document with ${pair.name}?`), h('p', { class: 'note receipt', testid: 'sign-review-cid' }, cid),
        note('The proof lasts 30 days. Anyone can see that a link carries a proof; only they can check it.'),
        button('Yes, I shared it', async () => {
          if (!v.live()) return;
          const token = await sealLink(pair.secret, pair.presence.privateKey, context(pair, outgoing(pair)), { cid, issued: now() });
          if (!v.live()) return;
          const box = h('textarea', { readonly: '', rows: '6', testid: 'sign-token' }, token), copied = h('p', { role: 'status', testid: 'sign-copied' });
          v.draw(h('h1', {}, 'Your proof is ready'),
            note(callback ? `Copy it, or choose below to return it to ${callback.origin} in its URL fragment. It works only together with this document address.`
              : 'Copy it and paste it into the app you came from. It works only together with this document address.'),
            box,
            callback && button(`Send proof back to ${callback.origin}`, () => returnWith({ ok: { cid, token } }), 'primary', 'sign-return-ok'),
            button('Copy the proof', async () => { try { await navigator.clipboard.writeText(token); copied.textContent = 'Copied.'; } catch { box.select(); copied.textContent = 'Select the text and copy it.'; } }, callback ? '' : 'primary', 'sign-copy'),
            copied, cancelButton(`Cancel and go back to ${callback?.origin}`), notApproval(), link('Done', '#/', '', 'sign-done'));
        }, 'primary', 'sign-yes'),
        button('No', () => {
          v.draw(h('h1', {}, 'No proof was made'),
            cancelButton(`Return cancellation to ${callback?.origin}`),
            link('Done', '#/', callback ? '' : 'primary', 'sign-done'));
        }, '', 'sign-no'));
    }, 'primary', 'sign-review'),
    cancelButton(`Cancel and go back to ${callback?.origin}`));
}

const REASONS = {
  'wrong-document': 'This proof is for a different document.',
  'not-yet': 'This proof is dated in the future. Check this device’s clock.',
  expired: 'This proof has expired. Ask the person, on a number you already had, to send it again.',
};

export async function verifyLinkScreen() {
  let parsed;
  try { parsed = parseSignedLinkRoute(location.hash); } catch (error) { return problem(error); }
  const requested = location.hash, pairs = (await listPairs()).filter(signable);
  if (location.hash !== requested) return;
  const v = view('Check a signed link');
  const failed = text => v.draw(h('h1', { testid: 'verify-result' }, 'Could not verify'), note(text),
    note('Slow down. Call back on a number you already know before you trust this document.'), link('Done', '#/', 'primary', 'verify-done'));
  let parts;
  try { parts = decodeLinkToken(parsed.token); } catch { return failed('The proof in this link is damaged or incomplete.'); }
  for (const pair of pairs) {
    let proof;
    try { proof = await openLink(pair.secret, pair.presence.peerKey, context(pair, incoming(pair)), parts); }
    catch { return failed('This proof was changed, or the signing keys with this person changed.'); }
    if (!proof) continue;
    const status = linkStatus(proof, parsed.cid, now());
    if (status !== 'ok') return failed(REASONS[status]);
    return v.draw(h('h1', { testid: 'verify-result' }, `Signed for you by ${pair.name}`),
      h('p', { class: `trust ${TRUST[pair.trust]?.cls ?? ''}`.trim() }, TRUST[pair.trust]?.label ?? 'Paired'),
      h('p', {}, `On ${formatDate(proof.issued * 1000)}. Valid until ${formatDate(proof.expires * 1000)}.`),
      h('p', { class: 'note receipt', testid: 'verify-cid' }, parsed.cid), notApproval(), link('Done', '#/', 'primary', 'verify-done'));
  }
  // Opening under a pair's outgoing direction means this device made it (its signature is ours, not the peer's).
  for (const pair of pairs) {
    let mine;
    try { mine = await openLink(pair.secret, pair.presence.peerKey, context(pair, outgoing(pair)), parts) !== null; } catch { mine = true; }
    if (mine) return failed(`You made this proof yourself, for ${pair.name}.`);
  }
  return failed('It was not made for you by anyone paired on this device.');
}
