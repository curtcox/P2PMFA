/** Local procedures. Provider settings must be changed with the provider, not in this app. */
export const LIMIT_STEPS = [
  { id: 'payments', title: 'Lower fast-payment limits', text: 'Ask your bank which daily limits you can lower for transfers and payment apps. Choose an amount that fits your needs. Ask how limits can be raised again.' },
  { id: 'payees', title: 'Ask about a wait for a new payee', text: 'Ask your bank whether it can delay a first payment to a new person. Ask if the wait can be skipped and who can change it. A promise in this app cannot stop a payment.' },
  { id: 'alerts', title: 'Choose who gets bank alerts', text: 'Ask which payment alerts your bank offers. If you want, ask whether someone you choose can get a copy. Agree what they will see. Never share your bank password. You can stop sharing.' },
  { id: 'broker', title: 'Name a trusted contact at your broker', text: 'Ask your investment firm about naming someone it can contact if it is worried. A trusted contact does not get permission to trade or take out money just by being named.' },
  { id: 'credit', title: 'Consider a credit freeze', text: 'In the US, you can freeze credit for free with each of the three credit bureaus. It can make new accounts harder to open in your name. It does not stop payments from accounts you already have. Elsewhere, ask your local consumer-protection service.' },
  { id: 'phone', title: 'Protect your phone number', text: 'Ask your phone company about an account PIN and a lock against moving your number or changing the SIM. Ask how to recover access safely. Keep the PIN private.' },
  { id: 'savings', title: 'Plan how to protect savings', text: 'Ask your bank about keeping everyday spending separate from savings, with lower limits or slower transfers where offered. Check costs and access for real needs. Decide with someone you choose, away from a surprise call.' },
];

export const LIMIT_CHOICES = {
  done: 'Done with my provider', ask: 'I will ask my provider', unavailable: 'Not offered', irrelevant: 'Not for me',
};

export const RESPONSE_STEPS = [
  { id: 'contact', title: 'Contact the payment provider now', text: 'Use the number on your card, a statement, or the provider’s own app. Say what happened. Ask whether they can stop, recall or reverse the payment. Ask for a case number. Do this before filling in notes here.' },
  { id: 'trusted', title: 'Bring in someone you choose', text: 'Call someone on a number you already know. Ask them to sit with you or help make calls. You did the right thing by telling someone.' },
  { id: 'secure', title: 'Secure accounts from a safe device', text: 'If you shared a password, change it and any reused password. Ask the provider to end other sessions. If someone had remote access, stop using that device for banking and get trusted technical help.' },
  { id: 'report', title: 'Report what happened', text: 'Use your local police and national fraud-reporting service. In the US, report internet crime to IC3 and scams to the FTC. If identity information was exposed, use IdentityTheft.gov. Reports do not replace calling the payment provider.' },
  { id: 'evidence', title: 'Keep a timeline and receipts', text: 'Keep messages, receipts, payment references and case numbers in a safe place. Note who you called and when. Do not send more money to someone promising recovery for a fee. Do not put passwords, PINs, pair secrets or full account numbers in this app.' },
  { id: 'pairs', title: 'Review devices and paired people', text: 'If a phone or account was taken over, tell your paired people using a known number. Revoke lost devices with the relevant service. Delete affected pairs and pair again in person. Do not refresh with a device you no longer trust.' },
  { id: 'followup', title: 'Today and tomorrow: follow up', text: 'Check your case with the payment provider. Review alerts and credit protections. Talk through what happened without blame, and update your family rules. Take a break and ask for help with the next steps.' },
];

export const PAYMENT_HELP = {
  bank: 'Bank transfer, wire, card or payment app: contact the bank, issuer or app you used. Ask for its fraud team and whether the payment can be stopped or recalled.',
  gift: 'Gift card: contact the card issuer. Keep the card and receipt. Ask whether any remaining value can be frozen or refunded.',
  crypto: 'Cryptocurrency: contact the exchange or kiosk operator you used. Give transaction details to investigators. Recovery may not be possible.',
  cash: 'Cash or gold: contact local police. If a package is still in transit, contact the delivery company immediately to ask about intercepting it.',
  none: 'No payment yet: end the call, send no codes or money, and call back on a number you already had. If you shared account access, contact that provider now.',
};

export const GUIDE_SOURCES = [
  ['FTC: after a scam', 'https://consumer.ftc.gov/articles/what-do-if-you-were-scammed'],
  ['OCC: fraudulent wire transfers', 'https://www.helpwithmybank.gov/help-topics/fraud-scams/scams/wire-transfer-scams/wire-transfer-scams-fraudulent.html'],
  ['USAGov: credit freezes', 'https://www.usa.gov/credit-freeze'],
  ['SEC and FINRA: trusted contacts', 'https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-trusted-contact'],
];

/** Human-readable, explicitly local evidence export; no upload or encryption is implied. */
export function responseText(record) {
  const date = (ms) => new Date(ms).toISOString();
  return [
    'P2PMFA — my response notes', 'Private, unencrypted copy. Share only with people you choose.',
    'These are my notes, not a verified record or a promise of recovery.',
    `Started: ${date(record.startedAt)}`,
    ...RESPONSE_STEPS.map((s) => `${s.title}: ${record.done[s.id] ? date(record.done[s.id]) : 'not marked done'}`),
    '', 'My timeline:', ...record.entries.map((e) => `${date(e.at)} — ${e.text}`), '',
  ].join('\n');
}
