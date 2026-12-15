/**
 * In-person pairing (spec §3). A starts and shows M1; B scans it and shows M2; A scans that and
 * shows M3; B scans it. Both then compare three words aloud before the pair is saved.
 * Any step done by pasting text instead of scanning marks the pair as "remote" (lower trust).
 */
import { toHex } from '../core/bytes.js';
import * as P from '../core/protocol.js';
import { decode, encode } from '../messages.js';
import { startScanner, qrSvg } from '../qr.js';
import { getSetting, putPair, addHistory, getPair } from '../store.js';
import { back, button, go, h, link, mount, note, onLeave, wordsBlock } from '../ui.js';

export async function pairScreen(mode) {
  if (!mode) {
    return mount('Pair',
      back(),
      h('h1', {}, 'Pair with someone'),
      h('p', {}, 'Do this together, in the same room, with both phones. It takes about a minute.'),
      h('p', {}, 'One of you starts. The other joins.'),
      h('div', { class: 'actions' },
        link('I will start', '#/pair/start', 'primary', 'pair-start'),
        link('They started; I will join', '#/pair/join', '', 'pair-join'),
        link('Vouch for two people pairing at a distance', '#/vouch', 'quiet', 'pair-vouch')));
  }
  const keys = await pairingKeys();
  if (!keys) {
    return mount('Pair', back('#/pair'), h('h1', {}, 'Please update this browser'),
      h('p', {}, 'Pairing needs a newer browser (Safari 17, Chrome 133, Firefox 130 or later). Your existing pairs still work.'));
  }
  const state = { role: mode === 'start' ? 'a' : 'b', keys, myName: await getSetting('myName'), remote: false };
  if (state.role === 'a') stepA1(state);
  else stepB1(state);
}

/**
 * Keys for one pairing, or null when this browser has no X25519. Only NotSupportedError means
 * that: a browser that has it can still fail to make a key once, so any other error is tried again.
 */
export async function pairingKeys(create = P.newPairingKeys) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await create();
    } catch (error) {
      if (error?.name === 'NotSupportedError') return null;
      if (attempt === 5) throw new Error('This device could not make a pairing key. Nothing was saved. Please try again.', { cause: error });
    }
  }
}

/** A code to show: QR plus a "send as text instead" fallback. */
function showCode(text, label, testid, state) {
  const area = h('textarea', { readonly: true, rows: '3', testid: `${testid}-text`, class: 'code-text' }, text);
  const details = h('details', { class: 'fallback' },
    h('summary', { testid: `${testid}-show-text` }, 'Not in the same room? Send this as text instead'),
    note('Pairing at a distance is marked lower trust. Only send it over a channel you are sure reaches them.'),
    area,
    button('Copy', async () => {
      state.remote = true;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        area.select();
      }
    }, 'small'));
  details.addEventListener('toggle', () => { if (details.open) state.remote = true; });
  return h('div', { class: 'show-code', testid }, qrSvg(text, label), details);
}

/** Camera scanner with a paste fallback. Calls onText(text, viaPaste). */
function scanCode(expected, onMessage, testid, state) {
  const error = h('p', { class: 'error', role: 'alert', testid: `${testid}-error` });
  const video = h('video', { class: 'scanner', 'aria-label': 'Camera view' });
  let done = false;
  const accept = (text, viaPaste) => {
    if (done) return;
    try {
      const msg = decode(text, expected);
      done = true;
      if (viaPaste) state.remote = true;
      onMessage(msg);
    } catch (e) {
      error.textContent = e.message;
    }
  };
  const cameraNote = h('p', { class: 'note' }, 'Point this phone at the code on their screen.');
  // scanCode builds its node before mount. Register cleanup only after that mount finishes.
  queueMicrotask(() => {
    if (!video.isConnected) return;
    const controller = new AbortController();
    onLeave(() => { done = true; controller.abort(); });
    startScanner(video, (text) => accept(text, false), { signal: controller.signal }).catch(() => {
      if (!video.isConnected || controller.signal.aborted) return;
      video.remove();
      cameraNote.textContent = 'The camera is not available. You can paste their code below instead.';
    });
  });
  const input = h('textarea', { rows: '3', testid: `${testid}-paste`, 'aria-label': 'Paste their code' });
  return h('div', { class: 'scan-code' }, video, cameraNote, error,
    h('details', { class: 'fallback' },
      h('summary', { testid: `${testid}-use-text` }, 'Paste their code as text instead'),
      input,
      button('Use this code', () => accept(input.value, true), 'small', `${testid}-submit`)));
}

const progress = (n) => h('p', { class: 'step' }, `Step ${n} of 4`);

async function stepA1(state) {
  state.commit = await P.commitment(state.keys.pub, state.keys.nonce);
  const text = encode({ t: 'm1', commit: state.commit, name: state.myName });
  mount('Pair', back('#/pair'), progress(1), h('h1', {}, 'Let them scan this'),
    h('p', {}, 'On their phone they tap "Pair with someone", then "They started; I will join".'),
    showCode(text, 'First pairing code', 'm1', state),
    button('Next: scan their code', () => stepA2(state), 'primary', 'next'));
}

function stepA2(state) {
  mount('Pair', back('#/pair'), progress(2), h('h1', {}, 'Scan their code'),
    scanCode('m2', (msg) => {
      state.peer = { pub: msg.pub, nonce: msg.nonce, name: msg.name };
      stepA3(state);
    }, 'm2', state));
}

async function stepA3(state) {
  const text = encode({ t: 'm3', pub: state.keys.pub, nonce: state.keys.nonce });
  mount('Pair', back('#/pair'), progress(3), h('h1', {}, 'Let them scan this one too'),
    showCode(text, 'Third pairing code', 'm3', state),
    button('Next: compare words', () => finish(state, { pubA: state.keys.pub, nonceA: state.keys.nonce, pubB: state.peer.pub, nonceB: state.peer.nonce }), 'primary', 'next'));
}

function stepB1(state) {
  mount('Pair', back('#/pair'), progress(1), h('h1', {}, 'Scan their code'),
    h('p', {}, 'They should be showing a code on "Let them scan this".'),
    scanCode('m1', (msg) => {
      state.peer = { commit: msg.commit, name: msg.name };
      stepB2(state);
    }, 'm1', state));
}

function stepB2(state) {
  const text = encode({ t: 'm2', pub: state.keys.pub, nonce: state.keys.nonce, name: state.myName });
  mount('Pair', back('#/pair'), progress(2), h('h1', {}, 'Let them scan this'),
    showCode(text, 'Second pairing code', 'm2', state),
    button('Next: scan their next code', () => stepB3(state), 'primary', 'next'));
}

function stepB3(state) {
  mount('Pair', back('#/pair'), progress(3), h('h1', {}, 'Scan their next code'),
    scanCode('m3', async (msg) => {
      if (!(await P.checkCommitment(state.peer.commit, msg.pub, msg.nonce))) return failed('Their codes do not belong together.');
      finish(state, { pubA: msg.pub, nonceA: msg.nonce, pubB: state.keys.pub, nonceB: state.keys.nonce });
    }, 'm3', state));
}

function failed(reason) {
  mount('Pairing failed', h('h1', {}, 'Pairing did not work'),
    h('p', { testid: 'pair-failed' }, `${reason} Nothing was saved. Start again, both of you, from the beginning.`),
    link('Start again', '#/pair', 'primary'));
}

async function finish(state, transcript) {
  let result;
  try {
    result = await P.finishPairing({ role: state.role, privateKey: state.keys.privateKey, ...transcript });
  } catch {
    return failed('Their code could not be used.');
  }
  const id = toHex(result.pairId);
  const existing = await getPair(id);
  const nameInput = h('input', { type: 'text', value: existing?.name || state.peer.name || '', maxlength: '40', testid: 'pair-name' });
  mount('Compare words', progress(4), h('h1', {}, 'Read these words to each other'),
    h('p', {}, 'Both phones should show the same three words.'),
    wordsBlock(result.confirm, 'confirm-words'),
    h('label', {}, 'Their name, as you want to see it', nameInput),
    h('div', { class: 'actions' },
      button('The words match', async () => {
        const trust = state.remote ? 'remote' : 'in-person';
        await putPair({ id, name: nameInput.value.trim() || 'Them', role: state.role, trust, created: Date.now(), epoch: 0, secret: result.secret, previous: null });
        await addHistory({ pairId: id, kind: 'pairing', result: 'verified', drill: false });
        go(`#/p/${id}`);
      }, 'primary', 'confirm-match'),
      button('The words are different', () => failed('The words did not match, so the pairing might have been interfered with.'), '', 'confirm-mismatch')));
}
