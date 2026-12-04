/**
 * S7 / A9 rules-first red-flag checker and shared-text review.
 * Runs only on this device. Output is always calm next steps, never a bare score or accusation.
 */
export const MAX_REVIEW_TEXT = 10000;
export const MAX_TRANSCRIPT_BYTES = 256 * 1024;
export const MAX_TRANSCRIPT_LINES = 2000;
const MAX_FINDINGS = 50;
const MAX_EXCERPT_CHARS = 200;

export const RED_FLAG_CHECKLIST = Object.freeze([
  {
    id: 'failed-check',
    label: 'They could not say their words, or the words did not match',
    explanation: 'A failed or unanswered check is the strongest signal to stop and verify another way.',
    nextStep: 'Hang up and call the person back on a number you already have.',
  },
  {
    id: 'secrecy',
    label: 'They asked you not to tell family, friends, or your bank',
    explanation: 'Real emergencies and real banks do not ask you to hide what is happening from people you trust.',
    nextStep: 'Tell one person you trust right now before doing anything else.',
  },
  {
    id: 'stay-on-line',
    label: 'They told you not to hang up, or to act right away',
    explanation: 'Pressure to stay on the line stops you from checking. A real emergency will still be real in ten minutes.',
    nextStep: 'Say "I always hang up and check first" and end the call.',
  },
  {
    id: 'gift-crypto-cash',
    label: 'They asked for gift cards, crypto, gold, or a cash pickup',
    explanation: 'Gift cards, crypto kiosks, gold and cash handed to a courier cannot be reversed once paid.',
    nextStep: 'Do not buy gift cards, withdraw cash for pickup, or use a crypto machine.',
  },
  {
    id: 'remote-access',
    label: 'They asked to connect to your computer or phone',
    explanation: 'Remote-access tools give someone full control of your screen and accounts.',
    nextStep: 'Do not install remote-access software or read out screen codes from a surprise call or pop-up.',
  },
  {
    id: 'share-code',
    label: 'They asked you to read back a code, password, or your app words',
    explanation: 'Codes sent by text or shown in an app can let someone take over an account or relay a check.',
    nextStep: 'Never read a one-time code, password, or your words to someone who contacted you.',
  },
  {
    id: 'coaching',
    label: 'They told you what to say to a bank teller or warning screen',
    explanation: 'Being coached on what to tell your bank is a strong sign someone is trying to get past bank protections.',
    nextStep: 'Stop the transfer and speak openly with your bank or a trusted person.',
  },
  {
    id: 'new-number',
    label: 'They said it is a new number or lost phone and cannot talk normally',
    explanation: 'Claiming a new number or broken phone is a common way to avoid a normal call back.',
    nextStep: 'Call the old number you already saved for them, or check with another family member.',
  },
]);

const TEXT_RULES = [
  {
    id: 'gift-cards',
    title: 'Gift cards mentioned as payment',
    explanation: 'Real banks, police and relatives do not ask to be paid with gift card numbers.',
    nextStep: 'Do not buy gift cards or read out card numbers.',
    match: (t) => /\b(?:buy|purchase|get|send|pay\s+with)\b[^.!?\n]{0,50}\bgift\s+cards?\b|\bgift\s+cards?\b[^.!?\n]{0,60}\b(?:numbers?|codes?|pins?|read\s+me|send|pay)\b|\b(?:in|with|using|by)\s+gift\s+cards\b|\b(?:bail|fines?|bond|ransom|taxes|warrant|fees?|owed?)\b[^.!?\n]{0,40}\bgift\s+cards?\b|\bgift\s+cards?\b[^.!?\n]{0,40}\b(?:bail|fines?|bond|ransom|taxes|warrant)\b/i.test(t),
  },
  {
    id: 'crypto-or-gold',
    title: 'Crypto machine, wallet, or gold payment',
    explanation: 'Payments through a crypto machine, government wallet claim, or gold coins are final.',
    nextStep: 'Do not deposit cash at a crypto machine or buy gold for a caller.',
    match: (t) => /\b(?:bitcoin|crypto(?:currency)?)\s*(?:atm|kiosk|machine|wallet)\b|\bsecure\s+government\s+wallet\b|\bbuy\s+gold\s+(?:coins?|bars?)\b|\b(?:deposit|send|transfer)\b[^.!?\n]{0,50}\b(?:crypto(?:currency)?|bitcoin|gold\s+(?:coins?|bars?))\b/i.test(t),
  },
  {
    id: 'courier-cash',
    title: 'Cash withdrawal or courier pickup',
    explanation: 'Courts, police and banks do not send a courier or officer to collect cash for safekeeping or bail.',
    nextStep: 'Do not withdraw cash or hand money to a courier.',
    match: (t) => /\b(?:courier|officer|agent)\b[^.!?\n]{0,55}\b(?:collect|pick\s*up|come\s+to\s+your\s+(?:house|home|door))\b|\bwithdraw\b[^.!?\n]{0,45}\bcash\b[^.!?\n]{0,65}\b(?:safekeeping|courier|collect|officer|bail)\b|\bcash\s+pickup\b/i.test(t),
  },
  {
    id: 'remote-access',
    title: 'Remote-access tool or tech-support warning',
    explanation: 'Real software companies do not put phone numbers in pop-up warnings or ask for remote access while you open your bank.',
    nextStep: 'Close the browser or restart the computer. Do not install remote-access tools.',
    match: (t) => /\b(?:anydesk|teamviewer|quick\s*assist|ultraviewer|splashtop|screenconnect|logmein|rustdesk)\b|\b(?:install|download)\b[^.!?\n]{0,40}\b(?:support\s+tool|remote\s+(?:access|support))\b|\b(?:computer|device)\s+is\s+(?:infected|hacked)\b[\s\S]{0,80}\b(?:do\s+not\s+turn\s+it\s+off|call\s+support|bank\s+details)\b|\blog\s+in\s+to\s+your\s+bank\b[^.!?\n]{0,50}\b(?:check\s+it['’]?s\s+safe|while\s+i\s+clean)\b/i.test(t),
  },
  {
    id: 'refund-overpayment',
    title: 'Claimed refund mistake',
    explanation: 'Claiming an accidental overpayment and asking you to send the difference back is a classic script.',
    nextStep: 'Hang up and check your real bank statement yourself after waiting.',
    match: (t) => /\b(?:accidentally|mistakenly)\s+refunded\b|\bsend\s+the\s+difference\s+back\b/i.test(t),
  },
  {
    id: 'safe-account',
    title: 'Request to move money to a "safe account"',
    explanation: 'No real bank asks you to move savings into a "safe account" during an incoming call.',
    nextStep: 'Hang up and call the number printed on the back of your bank card.',
    match: (t) => /\bsafe\s+account\b|\bmove\s+your\s+(?:money|savings)\b[^.!?\n]{0,50}\b(?:safe|secure|protected|until)\b/i.test(t),
  },
  {
    id: 'share-code',
    title: 'Request for a code or your verification words',
    explanation: 'Reading a text code or your own app words to someone who contacted you can let them hijack an account or relay a check.',
    nextStep: 'Do not read out any code or words. Whoever made contact must prove themselves first.',
    match: (t) => /\b(?:read|tell|send|give)\b[^.!?\n]{0,35}\b(?:(?:it|that)\s+back\s+to\s+me|6[- ]digit\s+code|(?:your|the)\s+(?:verification|security|one[- ]time|otp)\s+code|yours\s+first|your\s+code|the\s+three\s+words)\b|\btype\s+these\s+two\s+words\s+in\s+your\s+app\b|\bwhat['’]?s\s+yours\s+first\b|\bsend\s+you\s+a\s+code\b[^.!?\n]{0,40}\bread\s+it\s+back\b/i.test(t),
  },
  {
    id: 'secrecy',
    title: 'Request to keep this secret',
    explanation: 'Being asked not to tell family, friends, or bank staff removes the people who can help you double-check.',
    nextStep: 'Tell someone you trust what happened right away.',
    match: (t) => /\b(?:don['’]?t|do\s+not|promise\s+you\s+won['’]?t)\s+(?:tell|call|talk\s+to)\s+(?:anyone|anybody|family|mom|dad|staff|the\s+bank|the\s+branch)\b(?![^.!?\n]{0,35}\b(?:surprise|birthday|party|gift|present)\b)|\bif\s+you\s+tell\s+anyone\b|\bremember,\s*don['’]?t\s+tell\b/i.test(t),
  },
  {
    id: 'stay-on-line',
    title: 'Pressure not to hang up',
    explanation: 'Telling you not to hang up or to stay on the line prevents you from calling back on a known number.',
    nextStep: 'Hang up (or use a second phone) and call back on a number you already have.',
    match: (t) => /\b(?:don['’]?t|do\s+not)\s+hang\s+up\b|\bstay\s+on\s+(?:the|this)\s+line\b/i.test(t),
  },
  {
    id: 'coaching',
    title: 'Coaching on what to tell your bank or bypassing warnings',
    explanation: 'Telling you to lie to a bank teller, click past a warning, or turn off waits is a major red flag.',
    nextStep: 'Stop the transaction and talk openly with your bank or a trusted family member.',
    match: (t) => /\bif\s+(?:the\s+)?(?:branch|bank|teller|they)\s+(?:asks?|calls?)\b[^.!?\n]{0,60}\bsay\b|\bclick\s+past\s+(?:it|the\s+warning)\b|\bsmall\s+amounts?\b[^.!?\n]{0,50}\b(?:doesn['’]?t|won['’]?t|not)\s+trigger\b|\b(?:wait|family\s+app)\b[^.!?\n]{0,50}\bturn\s+that\s+off\b/i.test(t),
  },
  {
    id: 'new-number',
    title: 'New number or lost phone paired with an unusual request',
    explanation: 'A sudden "new number" text or lost-phone story is a common impersonation opening.',
    nextStep: 'Call the old number you already have saved, or reach them through another family member.',
    match: (t) => /\bthis\s+is\s+my\s+new\s+number\b|\bsave\s+(?:this|it)\s+and\s+delete\s+the\s+old\b|\b(?:dropped|lost|broke)\s+my\s+phone\b[^.!?\n]{0,90}\b(?:new\s+number|can['’]?t\s+talk|banking\s+app|pay\s+(?:it|a\s+bill)|set\s+up\s+the\s+family\s+app)\b/i.test(t),
  },
  {
    id: 'remote-re-pair',
    title: 'Request to re-pair remotely or delete an existing pair',
    explanation: 'Trusted pairs should be set up again in person, never by sending a QR screenshot over text.',
    nextStep: 'Do not send a QR screenshot or delete an existing pair until you verify in person or on a known number.',
    match: (t) => /\bscreenshot\s+of\s+the\s+qr\b|\bdelete\s+the\s+old\b[^.!?\n]{0,45}\blost\s+phone\b|\bset\s+up\s+the\s+family\s+app\s+again\b/i.test(t),
  },
  {
    id: 'urgent-money-story',
    title: 'Urgent money request with a crisis story',
    explanation: 'Urgent claims of being stuck abroad, a blocked card, or bail tonight should always be checked on a known number first.',
    nextStep: 'Do not send money on the same call or thread. Verify through your paired words or a known number.',
    match: (t) => /\b(?:stuck\s+abroad|card\s+got\s+blocked|bail\s+tonight)\b[\s\S]{0,80}\b(?:lend\s+me|send|needs?\s+\$|\$\d)/i.test(t),
  },
];

const LOSS_RULES = [
  {
    id: 'already-paid-irreversible',
    title: 'Possible payment already sent (gift cards, crypto, cash, or wire)',
    explanation: 'This looks like a payment or transfer may already have been made. Acting in the first hour gives the best chance of a bank stopping or recalling a transfer.',
    nextStep: 'Contact whoever handled the payment right now using the number on your card or statement.',
    match: (t) => /\b(?:i|we)\s+(?:already\s+|just\s+)?(?:sent|wired|transferred|paid|deposited|handed|gave|read\s+(?:them|out))\b[^.!?\n]{0,65}\b(?:gift\s+cards?|card\s+(?:numbers?|codes?)|bitcoin|crypto(?:currency)?|cash\s+to\s+the\s+courier|gold|safe\s+account|wire\s+transfer)\b/i.test(t),
  },
  {
    id: 'already-shared-access-or-code',
    title: 'Possible remote access or security code already shared',
    explanation: 'Installing remote-access software or sharing a one-time code or bank password means accounts may need urgent securing.',
    nextStep: 'Disconnect the computer from the internet, remove remote-access software, and change passwords from a clean device.',
    match: (t) => /\b(?:(?:i|we)\s+(?:already\s+|just\s+)?|and\s+)(?:installed|downloaded|let\s+them\s+connect|gave\s+them\s+remote\s+access|read\s+(?:them\s+)?back|gave\s+them)\b[^.!?\n]{0,55}\b(?:anydesk|teamviewer|quick\s*assist|ultraviewer|remote\s+access|6[- ]digit\s+code|verification\s+code|bank\s+password|my\s+pin)\b/i.test(t),
  },
];

export function evaluateRedFlags({ checkFailed = false, checklist = [], text = '' } = {}) {
  const signals = [];
  const seenIds = new Set();
  const add = (signal) => {
    if (seenIds.has(signal.id)) return;
    seenIds.add(signal.id);
    signals.push(Object.freeze(signal));
  };

  if (checkFailed) {
    const item = RED_FLAG_CHECKLIST[0];
    add({ id: item.id, source: 'check', title: item.label, explanation: item.explanation, nextStep: item.nextStep });
  }

  const checkedSet = new Set(Array.isArray(checklist) ? checklist : []);
  for (const item of RED_FLAG_CHECKLIST) {
    if (checkedSet.has(item.id)) {
      add({ id: item.id, source: 'checklist', title: item.label, explanation: item.explanation, nextStep: item.nextStep });
    }
  }

  const clipped = typeof text === 'string' ? text.slice(0, MAX_REVIEW_TEXT) : '';
  if (clipped.trim()) {
    for (const rule of TEXT_RULES) {
      if (rule.match(clipped)) {
        add({ id: rule.id, source: 'text', title: rule.title, explanation: rule.explanation, nextStep: rule.nextStep });
      }
    }
  }

  const steps = [];
  const seenSteps = new Set();
  const pushStep = (s) => { if (!seenSteps.has(s)) { seenSteps.add(s); steps.push(s); } };
  if (signals.length) {
    pushStep('Slow down. Do not send money, codes, or passwords on this call or thread.');
    for (const s of signals) pushStep(s.nextStep);
    pushStep('Check with a paired person using this app, or call back on a number you already had.');
  } else {
    pushStep('If anyone is asking for money, a code, or secrecy, still hang up and call back on a number you already have.');
  }

  return Object.freeze({
    level: signals.length ? 'pause' : 'none',
    signals: Object.freeze(signals),
    steps: Object.freeze(steps),
  });
}

/**
 * Offline S9 call-log / transcript / exported-chat reviewer.
 * Scans line by line (and adjacent 2-line pairs) in memory, returning flagged excerpts and calm
 * next steps, escalating directly to the S5 golden-hour runbook when signs of a loss appear.
 */
export function evaluateTranscript(rawText = '') {
  const text = typeof rawText === 'string' ? rawText : '';
  const byteTruncated = text.length > MAX_TRANSCRIPT_BYTES;
  const bounded = byteTruncated ? text.slice(0, MAX_TRANSCRIPT_BYTES) : text;
  const allLines = bounded.split(/\r?\n/);
  const lineTruncated = allLines.length > MAX_TRANSCRIPT_LINES;
  const lines = lineTruncated ? allLines.slice(0, MAX_TRANSCRIPT_LINES) : allLines;

  const overallSignals = [];
  const overallSeen = new Set();
  const lossSignals = [];
  const lossSeen = new Set();
  const findings = [];
  let nonEmptyCount = 0;

  const recordOverall = (rule, source) => {
    if (overallSeen.has(rule.id)) return;
    overallSeen.add(rule.id);
    overallSignals.push(Object.freeze({ id: rule.id, source, title: rule.title, explanation: rule.explanation, nextStep: rule.nextStep }));
  };
  const recordLoss = (rule) => {
    if (lossSeen.has(rule.id)) return;
    lossSeen.add(rule.id);
    lossSignals.push(Object.freeze({ id: rule.id, source: 'loss', title: rule.title, explanation: rule.explanation, nextStep: rule.nextStep }));
  };

  let prevNonEmpty = '';
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    nonEmptyCount++;
    const pairWindow = prevNonEmpty ? `${prevNonEmpty}\n${trimmed}` : trimmed;
    const lineMatched = [];

    for (const rule of TEXT_RULES) {
      if (rule.match(trimmed) || (prevNonEmpty && !rule.match(prevNonEmpty) && rule.match(pairWindow))) {
        lineMatched.push(rule.title);
        recordOverall(rule, 'transcript');
      }
    }
    for (const rule of LOSS_RULES) {
      if (rule.match(trimmed) || (prevNonEmpty && !rule.match(prevNonEmpty) && rule.match(pairWindow))) {
        lineMatched.push(rule.title);
        recordLoss(rule);
      }
    }

    if (lineMatched.length && findings.length < MAX_FINDINGS) {
      findings.push(Object.freeze({
        lineNumber: i + 1,
        excerpt: trimmed.length > MAX_EXCERPT_CHARS ? `${trimmed.slice(0, MAX_EXCERPT_CHARS)}…` : trimmed,
        titles: Object.freeze(lineMatched),
      }));
    }
    prevNonEmpty = trimmed;
  }

  const steps = [];
  const seenSteps = new Set();
  const pushStep = (s) => { if (!seenSteps.has(s)) { seenSteps.add(s); steps.push(s); } };
  if (lossSignals.length) {
    pushStep('Act now, even if you are not sure: open the get-help steps and call whoever handled the payment on the number on your card.');
    for (const s of lossSignals) pushStep(s.nextStep);
    for (const s of overallSignals) pushStep(s.nextStep);
  } else if (overallSignals.length) {
    pushStep('Slow down. Do not send money, codes, or passwords on this call or thread.');
    for (const s of overallSignals) pushStep(s.nextStep);
    pushStep('If you already paid or shared a code, open the get-help steps right away.');
  } else {
    pushStep('Rules can miss real scams. If anything in this log involved money, a code, or secrecy, still check on a number you already have.');
  }

  const level = lossSignals.length ? 'respond' : (overallSignals.length ? 'pause' : 'none');
  return Object.freeze({
    level,
    linesScanned: nonEmptyCount,
    truncated: byteTruncated || lineTruncated,
    signals: Object.freeze(overallSignals),
    lossSignals: Object.freeze(lossSignals),
    findings: Object.freeze(findings),
    steps: Object.freeze(steps),
  });
}
