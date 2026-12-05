/**
 * Office device screens (S12 institution pairing, spec/institution-v1.md): turning office mode
 * on or off, the staff-name step before codes are shown, the office's own relay question and
 * the local office log. Nothing is sent; a copy of the log is made only when the office saves it.
 */
import { allHistory, getSetting, listPairs, setSetting } from '../store.js';
import { cleanOfficeName, currentStaff, OFFICE_SETTING, officeLog, officeLogText, officeOf, setStaff } from '../office.js';
import { back, button, formatDate, go, h, link, mount, note, onLeave } from '../ui.js';

export const getOffice = async () => officeOf(await getSetting(OFFICE_SETTING));

/**
 * Before an office device shows or checks any words, the person using it types their name.
 * Calls `next(staff)` once a name is known for this tab.
 */
export function withStaff(office, pair, next) {
  const known = currentStaff();
  if (known) return next(known);
  const input = h('input', { type: 'text', maxlength: '40', autocomplete: 'name', testid: 'staff-name' });
  const error = h('p', { class: 'error', role: 'alert', testid: 'staff-error' });
  const save = () => {
    const staff = setStaff(input.value);
    if (!staff) {
      error.textContent = 'Type your name first.';
      return input.focus();
    }
    return next(staff);
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  mount('Who is this?', back(`#/p/${pair.id}`),
    h('p', { class: 'label' }, office.name),
    h('h1', { testid: 'staff-title' }, 'Who is using this office device?'),
    h('label', {}, 'Your name', input), error,
    note('Your name goes in the office log on this device each time you show or check words. It is kept for this tab until it closes.'),
    button('Next', save, 'primary', 'staff-save'));
  input.focus();
  return null;
}

/** Shown on an office device when a customer checks a request nobody at the office made. */
export function officeNotMe(office, pair, banner) {
  mount('Do not answer', banner,
    h('h1', { testid: 'not-me' }, 'Do not read any words'),
    h('p', { class: 'big' }, `Someone may be pretending to be ${office.name} to ${pair.name}, or pretending to be ${pair.name} to you.`),
    h('ol', { class: 'rules', testid: 'office-not-me' },
      h('li', {}, 'End this call.'),
      h('li', {}, `Call ${pair.name} on the number in their file, not a number from this call.`),
      h('li', {}, `Tell them: "Nobody here contacted you about this. Please do not pay or share anything."`),
      h('li', {}, 'Tell your fraud or security team. This check is saved in the office log.')),
    link('Back', `#/p/${pair.id}`, 'primary'));
}

/** Small line on the pair screen: who the office log will name. */
export function staffLine(office, pairId) {
  const staff = currentStaff();
  if (!staff) return note(`Office device for ${office.name}. You will be asked your name before any words show.`);
  return h('p', { class: 'note', testid: 'staff-line' }, `Office device for ${office.name}. Using it: ${staff}. `,
    h('a', { href: '#', testid: 'staff-change', onclick: (e) => { e.preventDefault(); setStaff(''); go(`#/p/${pairId}`); } }, 'Not you?'));
}

export async function officeScreen() {
  const office = await getOffice();
  const [pairs, history] = await Promise.all([listPairs(), allHistory()]);
  const rows = officeLog(pairs, history);
  const nameInput = h('input', { type: 'text', maxlength: '60', value: office?.name || '', testid: 'office-name' });
  const error = h('p', { class: 'error', role: 'alert', testid: 'office-error' });
  let url = null;
  const revoke = () => { if (url) URL.revokeObjectURL(url); url = null; };
  onLeave(revoke);

  const turnOn = async () => {
    const name = cleanOfficeName(nameInput.value);
    if (!name) {
      error.textContent = 'Type the name customers know your office by.';
      return nameInput.focus();
    }
    await setSetting(OFFICE_SETTING, { name });
    return go('#/office');
  };
  const turnOff = async () => {
    await setSetting(OFFICE_SETTING, null);
    setStaff('');
    go('#/office');
  };

  const saveArea = h('div', { class: 'actions' });
  const prepareCopy = () => {
    revoke();
    url = URL.createObjectURL(new Blob([officeLogText(office, rows)], { type: 'text/plain;charset=utf-8' }));
    saveArea.replaceChildren(
      h('a', { class: 'btn primary', href: url, download: 'office-log.txt', testid: 'office-log-download' }, 'Save the log as a file'),
      note('A saved file is outside this app. Keep it where your office keeps its records.'));
  };

  mount('Office device', back(),
    h('h1', { testid: 'office-title' }, 'Office device'),
    h('p', { class: 'big' }, 'For a bank, surgery or business that wants customers to be able to check calls from it.'),
    h('ol', { class: 'rules' },
      h('li', {}, 'Use a phone or tablet that stays at the office. Pair with customers in person, at the office.'),
      h('li', {}, 'Staff never pair customers on their own phones. When staff leave, customers keep their pair with the office.'),
      h('li', {}, 'Whoever calls proves first: staff read the office words to the customer before asking anything.'),
      h('li', {}, 'If a customer checks a request and nobody here made it, read no words and call the customer back.')),
    office
      ? [h('p', { testid: 'office-on' }, `This is the office device for ${office.name}.`),
        h('label', {}, 'Office name', nameInput), error,
        h('div', { class: 'actions' },
          button('Save the name', turnOn, 'small', 'office-save'),
          button('This is not an office device', turnOff, 'quiet', 'office-off'))]
      : [h('label', {}, 'Office name customers know', nameInput), error,
        button('Make this an office device', turnOn, 'primary', 'office-save')],
    link('Lock this device with a fingerprint, face, PIN or security key', '#/unlock-settings', '', 'office-unlock'),
    note('Strongly recommended: anyone who picks up an unlocked office device can read every customer’s words.'),
    office && h('h2', {}, 'Office log'),
    office && note('Who showed or checked words, for which customer, and the result. Staff names are typed by staff and are not proof. The log stays on this device; anyone who controls the device can change it.'),
    !office ? null : rows.length
      ? [h('ul', { class: 'history', testid: 'office-log' }, ...rows.slice(0, 100).map((r) =>
        h('li', {}, `${formatDate(r.at)}: ${r.customer}, ${r.staff}, ${r.practice ? 'practice, ' : ''}${r.action}${r.result ? `, ${r.result}` : ''}`))),
      rows.length > 100 && note(`Showing the newest 100 of ${rows.length}. The saved file has them all.`),
      button('Make a copy of the log', prepareCopy, '', 'office-log-copy'), saveArea]
      : h('p', { testid: 'office-log-empty' }, 'Nothing yet.'));
}
