/**
 * S10 speakerphone listener screen. Announced, on-device only, cleared on leave.
 * See app/js/listener.js and disclosures/listener.json.
 */
import { failed } from '../problem-log.js';
import { createListenSession, installLocalSpeech, localSpeechStatus, startLocalRecognizer } from '../listener.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

const SHOWN_LINES = 8;
const ANNOUNCEMENT = 'I have an app listening to this call on speaker. It stays on my phone and nothing is recorded.';

export async function listenScreen() {
  const lang = navigator.language || 'en-US';
  const session = createListenSession();
  let recognizer = null;
  let status = await localSpeechStatus(lang);

  const announced = h('input', { type: 'checkbox', testid: 'listen-announced' });
  const statusBox = h('div', { role: 'status', testid: 'listen-status' });
  const controls = h('div', { class: 'actions' });
  const warnings = h('div', { role: 'status', 'aria-live': 'polite', testid: 'listen-warnings' });
  const linesList = h('ul', { class: 'history', testid: 'listen-lines' });
  const typed = h('input', { type: 'text', maxlength: '500', testid: 'listen-typed', 'aria-label': 'Type what the caller said', autocomplete: 'off' });

  const renderLines = () => {
    const recent = session.lines().slice(-SHOWN_LINES);
    linesList.replaceChildren(...recent.map((t) => h('li', {}, t)));
  };

  const renderWarnings = () => {
    const report = session.report();
    if (report.level === 'none') {
      warnings.replaceChildren(note(session.lines().length
        ? 'No common warning sign heard so far. Rules can miss things: any request for money, a code or a secret still means hang up and check.'
        : 'Warnings will appear here.'));
      return;
    }
    const respond = report.level === 'respond';
    warnings.replaceChildren(h('section', { class: 'sharing-feature banner' },
      h('h2', { testid: 'listen-verdict' }, respond ? 'It sounds like something may already have been paid or shared' : 'Warning sign heard: slow down'),
      h('p', { class: 'big' }, respond
        ? 'Acting quickly helps. Hang up and get help now.'
        : 'This does not prove anything by itself. Say "I always hang up and call back" and end the call.'),
      h('ul', { class: 'rules', testid: 'listen-signals' }, ...[...report.lossSignals, ...report.signals].map((s) =>
        h('li', {}, h('strong', {}, s.title), ': ', s.nextStep))),
      h('div', { class: 'actions' },
        respond
          ? link('Get help now', '#/response', 'primary', 'listen-response')
          : link('Slow down: start a 10-minute pause', '#/slow-down', 'primary', 'listen-slowdown'),
        respond
          ? link('Slow down: start a 10-minute pause', '#/slow-down', '', 'listen-slowdown')
          : link('I may have already paid or shared something', '#/response', '', 'listen-response'))));
  };

  const addLine = (text) => {
    const { newSignals } = session.addLine(text);
    renderLines();
    renderWarnings();
    if (newSignals.length && navigator.vibrate) navigator.vibrate(300);
  };

  const stop = () => {
    recognizer?.stop();
    recognizer = null;
  };

  const renderControls = () => {
    const listening = Boolean(recognizer?.active());
    const parts = [];
    if (status === 'unsupported' || status === 'unavailable') {
      statusBox.replaceChildren(note('This browser cannot turn speech into text on this device only, so listening stays off. You can type what they say below instead.', 'warn'));
    } else if (status === 'downloadable' || status === 'downloading') {
      statusBox.replaceChildren(note('To listen on this device only, your browser needs its speech pack first. Your browser downloads it once from its maker. No call audio is sent.'));
      parts.push(button(status === 'downloading' ? 'Getting the speech pack…' : 'Get the speech pack', getPack, '', 'listen-install'));
    } else if (listening) {
      statusBox.replaceChildren(h('p', { class: 'big', testid: 'listen-on' }, 'Listening on this device. Tap Stop when the call ends.'));
      parts.push(button('Stop listening', () => { stop(); renderControls(); }, 'primary', 'listen-stop'));
    } else {
      statusBox.replaceChildren(note('Ready. Speech is turned into text on this device only.'));
      const start = button('Start listening', startListening, 'primary', 'listen-start');
      start.disabled = !announced.checked;
      parts.push(start);
    }
    controls.replaceChildren(...parts);
  };

  const getPack = async () => {
    status = 'downloading';
    renderControls();
    await installLocalSpeech(lang);
    status = await localSpeechStatus(lang);
    renderControls();
  };

  const startListening = () => {
    if (!announced.checked) return;
    try {
      recognizer = startLocalRecognizer({
        lang,
        onLine: addLine,
        onError: (code) => {
          statusBox.replaceChildren(h('p', { class: 'error', role: 'alert', testid: 'listen-error' },
            code === 'not-allowed' ? 'The microphone was not allowed. You can type what they say below instead.' : 'Listening stopped. You can start again or type what they say below.'));
        },
        onEnd: (reason) => {
          recognizer = null;
          if (reason === 'stopped') return;
          controls.replaceChildren();
          const again = button('Start listening', startListening, 'primary', 'listen-start');
          controls.append(again);
          if (reason === 'time-limit') statusBox.replaceChildren(note('Listening stopped after one hour. Start again if the call is still going.'));
        },
      });
    } catch (error) {
      failed('starting to listen', error);
      recognizer = null;
      status = 'unavailable';
      renderControls();
      statusBox.append(h('p', { class: 'error', role: 'alert', testid: 'listen-error' }, String(error.message || error)));
      return;
    }
    renderControls();
  };

  announced.addEventListener('change', renderControls);
  const addTyped = () => {
    addLine(typed.value);
    typed.value = '';
    typed.focus();
  };
  typed.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } });

  const clear = () => {
    stop();
    session.clear();
    typed.value = '';
    renderLines();
    renderWarnings();
  };
  const onHidden = () => { if (document.hidden) { stop(); renderControls(); } };

  const shown = mount('Listen to a call on speaker', back(),
    h('h1', {}, 'Listen to a call on speaker'),
    note('Put the call on speaker. This screen listens for warning signs such as gift cards, secrecy or a courier. Words are turned into text on this device only. Nothing is saved or sent, and everything clears when you leave.'),
    h('h2', {}, 'First, tell the caller'),
    h('p', { class: 'big', testid: 'listen-script' }, `Say: "${ANNOUNCEMENT}"`),
    h('label', { class: 'pair-link' }, announced, ' I told the caller this app is listening'),
    statusBox,
    controls,
    warnings,
    h('h2', {}, 'What was heard'),
    linesList,
    h('h2', {}, 'Or type what they said'),
    h('label', {}, 'What the caller said', typed),
    h('div', { class: 'actions' },
      button('Check this line', addTyped, '', 'listen-add'),
      button('Clear this screen', clear, 'quiet', 'listen-clear')),
    note('An old phone or tablet on the kitchen counter works well as a listener. It never decides for you: if anything feels wrong, hang up and call back on a number you already have.'));
  if (!shown) return;
  renderControls();
  renderWarnings();
  document.addEventListener('visibilitychange', onHidden);
  onLeave(() => {
    document.removeEventListener('visibilitychange', onHidden);
    clear();
  });
}
