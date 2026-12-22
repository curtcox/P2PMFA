/**
 * S12 office device (institution pairing, spec/institution-v1.md). An office keeps its customer
 * pairs on a device that stays at the office, so customers keep their pair when staff change.
 * The protocol is unchanged: this module only adds staff names to the local log, office wording
 * for the special question, and a plain-text copy of the log. Nothing here is sent anywhere.
 */
import { KIND_TEXT } from './request-kinds.js';
import { allHistory, getSetting, listPairs, setSetting } from './store.js';

const OFFICE_SETTING = 'office';
export const STAFF_KEY = 'p2pmfa-office-staff';
export const OFFICE_NAME_MAX = 60;
export const STAFF_NAME_MAX = 40;

// eslint-disable-next-line no-control-regex -- strips control characters from names
const clean = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** The saved office setting, or null when this is not an office device. */
export function officeOf(setting) {
  const name = clean(setting?.name, OFFICE_NAME_MAX);
  return name ? { name } : null;
}

/** This device's office, or null when it is not an office device. */
export const getOffice = async () => officeOf(await getSetting(OFFICE_SETTING));

/** Makes this an office device, or renames it. Returns false when the name is empty. */
export async function saveOffice(value) {
  const office = officeOf({ name: value });
  if (office) await setSetting(OFFICE_SETTING, office);
  return Boolean(office);
}

export async function removeOffice() {
  await setSetting(OFFICE_SETTING, null);
  setStaff('');
}

export const cleanStaffName = (value) => clean(value, STAFF_NAME_MAX);

/** The staff name typed in this tab. It lasts until the tab closes or someone changes it. */
export function currentStaff(storage = globalThis.sessionStorage) {
  try {
    return cleanStaffName(storage?.getItem(STAFF_KEY) || '');
  } catch {
    return '';
  }
}

export function setStaff(name, storage = globalThis.sessionStorage) {
  const staff = cleanStaffName(name);
  try {
    if (staff) storage?.setItem(STAFF_KEY, staff);
    else storage?.removeItem(STAFF_KEY);
  } catch {
    return '';
  }
  return staff;
}

/** The relay question an office answers before reading response words (spec §4). */
export function officeQuestion(office, pairName, kind) {
  const about = (KIND_TEXT[kind] || KIND_TEXT.other).office;
  return `Did someone at ${office.name} contact ${pairName} about ${about} today?`;
}

const ACTIONS = {
  shown: () => 'read our words to them',
  code: () => 'checked their words',
  request: (row) => `asked them the special question${row.requestKind ? ` (${row.requestKind})` : ''}`,
  answer: (row) => `answered their special question${row.requestKind ? ` (${row.requestKind})` : ''}`,
  refresh: () => 'refreshed codes together',
};

const RESULTS = {
  verified: 'words matched',
  failed: 'words did not match',
  unanswered: 'they could not say any',
  answered: 'we read the answer',
  declined: 'we did not ask: no words read',
  shown: '',
};

/** Log rows for the office screen, newest first. Practice rows are labelled, not hidden. */
export function officeLog(pairs, history, limit = 500) {
  const names = new Map(pairs.map((p) => [p.id, p.name]));
  return history
    .filter((row) => names.has(row.pairId) || row.staff)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
    .map((row) => ({
      at: row.at,
      customer: names.get(row.pairId) || 'Deleted pair',
      staff: row.staff || 'Not recorded',
      action: (ACTIONS[row.kind] || (() => row.kind || 'unknown'))(row),
      result: RESULTS[row.result] ?? row.result ?? '',
      practice: Boolean(row.drill),
    }));
}

export const loadOfficeLog = async () => officeLog(await listPairs(), await allHistory());

const stamp = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

/** A plain-text copy of the log, made only when the office saves it. */
export function officeLogText(office, rows, now = Date.now()) {
  const lines = [
    `Office log for ${office?.name || 'this device'}`,
    `Saved ${stamp(now)}. ${rows.length} entr${rows.length === 1 ? 'y' : 'ies'}, newest first.`,
    'Staff names are typed by staff and are not proof. Anyone who controls this device can change this log.',
    '',
  ];
  for (const row of rows) {
    const result = row.result ? `: ${row.result}` : '';
    lines.push(`${stamp(row.at)} | ${row.customer} | ${row.staff} | ${row.practice ? 'PRACTICE ' : ''}${row.action}${result}`);
  }
  return `${lines.join('\n')}\n`;
}
