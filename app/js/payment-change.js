/**
 * S12 / P12 payment-change check for a small office. Pure rules, no storage, no network.
 * The answers are the person's own notes: this module cannot check a call happened.
 * Output is always a next step, never a verdict about the requester.
 */

export const CHANGE_KINDS = {
  details: 'New or changed bank details for someone we already pay',
  payee: 'A new person or company to pay',
  method: 'Pay by gift card, crypto, cash or a courier',
  urgent: 'An urgent or unusual transfer',
};

export const CHANNELS = {
  email: 'Email or a reply in a message thread',
  call: 'Phone call',
  video: 'Video call or online meeting',
  text: 'Text or chat message',
  letter: 'Letter or invoice',
  person: 'In person, from someone we know',
};

export const CALLBACK_SOURCES = {
  records: 'Our own records from before the request',
  website: 'The company’s official website, typed in myself',
  request: 'A number or address in the request itself',
  none: 'I have not called back yet',
};

export const CALLBACK_RESULTS = {
  confirmed: 'Someone we already know confirmed the change and the old details',
  denied: 'They did not know about the change',
  unreached: 'I could not reach anyone',
};

export const PRESSURE_SIGNS = [
  { id: 'secret', label: 'They asked to keep it confidential or not tell anyone' },
  { id: 'hurry', label: 'They said it must happen today or within the hour' },
  { id: 'skip', label: 'Someone asked to skip the call back or the second person' },
  { id: 'reply', label: 'They asked us to reply or call only on new contact details' },
];

export const MAX_FIELD = 120;

/** Trims, removes control characters and caps a free-text note. */
// eslint-disable-next-line no-control-regex -- removing control characters is the point.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
export const cleanField = (value) => String(value ?? '')
  .replace(CONTROL, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, MAX_FIELD);

const pick = (table, value) => (Object.hasOwn(table, value) ? value : '');

/** Normalizes raw form answers into a known shape. */
export function normalizeAnswers(raw = {}) {
  const pressure = new Set(Array.isArray(raw.pressure) ? raw.pressure : []);
  return {
    kind: pick(CHANGE_KINDS, raw.kind),
    channel: pick(CHANNELS, raw.channel),
    requester: cleanField(raw.requester),
    source: pick(CALLBACK_SOURCES, raw.source),
    result: pick(CALLBACK_RESULTS, raw.result),
    spokeTo: cleanField(raw.spokeTo),
    numberUsed: cleanField(raw.numberUsed),
    large: raw.large === true,
    secondName: cleanField(raw.secondName),
    secondChecked: raw.secondChecked === true,
    pressure: PRESSURE_SIGNS.map((s) => s.id).filter((id) => pressure.has(id)),
  };
}

/**
 * Decides the next step from the answers.
 * @returns {{ ready: boolean, missing: string[], reasons: {id: string, text: string}[], steps: string[] }}
 */
export function evaluatePaymentChange(raw) {
  const a = normalizeAnswers(raw);
  const missing = [];
  if (!a.kind) missing.push('What is being asked');
  if (!a.channel) missing.push('How the request arrived');
  if (!a.source) missing.push('Where the call-back number came from');
  if (a.source && a.source !== 'none' && !a.result) missing.push('What happened on the call back');
  const reasons = [];
  const add = (id, text) => reasons.push({ id, text });
  if (a.source === 'none') add('no-callback', 'No call back yet. Call on a number from before the request.');
  if (a.source === 'request') add('request-number', 'The number came from the request itself. Someone faking the request can answer it. Call again on a number from your own records or the official website.');
  if (a.source && a.source !== 'none' && a.source !== 'request') {
    if (a.result === 'denied') add('denied', 'The people you already know did not ask for this change. Do not pay to the new details. Tell the person who handles fraud at work, and your bank.');
    if (a.result === 'unreached') add('unreached', 'Nobody confirmed the change. Keep paying the old way, or wait, until someone you know confirms it.');
    if (a.result === 'confirmed' && !a.spokeTo) add('who', 'Write down who you spoke to.');
  }
  if (a.kind === 'method') add('method', 'Businesses and offices do not normally ask to be paid by gift card, crypto, cash or courier. Do not pay this way until a second person has checked it with you.');
  if ((a.large || a.kind === 'method') && !(a.secondName && a.secondChecked)) {
    add('second', 'A second person must check this themselves: the original invoice and your call-back note, not just your message.');
  }
  for (const id of a.pressure) {
    const text = {
      secret: 'Secrecy is a reason to slow down. Real requests can wait for your normal checks.',
      hurry: 'Hurry is a reason to slow down. A real deadline can survive a call back.',
      skip: 'A request to skip the call back or the second person is the warning sign. Nobody, however senior, can waive these rules.',
      reply: 'Being told to use only new contact details is a reason to call the number you already had.',
    }[id];
    add(`pressure-${id}`, text);
  }
  const ready = missing.length === 0 && reasons.length === 0;
  const steps = ready
    ? [
      'Follow your normal payment rules and approvals.',
      'Where your bank allows it, send a small test amount first and confirm it arrived by calling back again.',
      'Keep this record with the payment.',
    ]
    : [
      'Do not pay to the new details yet.',
      'Call back on a number you already had, and speak to someone you know there.',
      'Ask a second person to check it with you.',
      'If money already went, call your bank’s fraud line now and ask them to recall it.',
    ];
  return { ready, missing, reasons, steps };
}

/** Plain-text record to print or keep with the payment. Not a verified record. */
export function paymentChangeRecord(raw, now = Date.now()) {
  const a = normalizeAnswers(raw);
  const r = evaluatePaymentChange(a);
  const or = (value, fallback = 'not given') => value || fallback;
  return [
    'P2PMFA — payment change check',
    'Our own notes. This app cannot check that a call happened. Nothing was saved or sent by the app.',
    `Date: ${new Date(now).toISOString()}`,
    `Request: ${or(CHANGE_KINDS[a.kind])}`,
    `From: ${or(a.requester)}`,
    `Arrived by: ${or(CHANNELS[a.channel])}`,
    `Call-back number came from: ${or(CALLBACK_SOURCES[a.source])}`,
    `Number used: ${or(a.numberUsed)}`,
    `Spoke to: ${or(a.spokeTo)}`,
    `Call-back result: ${or(CALLBACK_RESULTS[a.result])}`,
    `Large transfer: ${a.large ? 'yes' : 'no'}`,
    `Second person: ${or(a.secondName)}${a.secondName ? (a.secondChecked ? ' (checked the invoice and call-back note)' : ' (has not checked yet)') : ''}`,
    `Pressure signs: ${a.pressure.length ? a.pressure.map((id) => PRESSURE_SIGNS.find((s) => s.id === id).label).join('; ') : 'none noted'}`,
    '',
    `Next step: ${r.ready ? 'checks done; follow normal payment rules' : 'do not pay to the new details yet'}`,
    ...r.missing.map((m) => `Not answered: ${m}`),
    ...r.reasons.map((x) => `- ${x.text}`),
    '',
  ].join('\n');
}
