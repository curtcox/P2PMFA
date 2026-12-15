#!/usr/bin/env node
/** Keep the public, printable procedures and offline app advice on one reviewed source. */
import { readFileSync, writeFileSync } from 'node:fs';
import { GUIDE_SOURCES, LIMIT_STEPS, RESPONSE_STEPS, PAYMENT_HELP } from '../app/js/safety-guides.js';
import { SERVICES } from '../app/js/services.js';

const escape = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const paragraphs = (steps) => steps.map((s) => `<section><h2>${escape(s.title)}</h2>\n<p>${escape(s.text)}</p>\n<p class="note">□ Done &nbsp; □ To ask about &nbsp; □ Not offered / not for me</p></section>`).join('\n');
function page(title, body, sources) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escape(title)} · P2PMFA</title>
<link rel="stylesheet" href="../css/site.css">
</head>
<body>
<a class="skip" href="#main">Skip to the main text</a>
<header class="site"><div class="wrap"><a class="brand" href="../index.html">P2PMFA · Is it really you?</a></div></header>
<main id="main" class="wrap">
<h1>${escape(title)}</h1>
<p class="no-print">Use your browser’s Print menu for a paper copy. You can also use these steps in the <a href="${SERVICES.app}/">offline app</a>.</p>
${body}
<h2>Official guidance</h2>
<p class="note">US sources checked December 2, 2026. Outside the US, use your local providers and authorities.</p>
<ul>${sources.map(([label, href]) => `<li><a href="${href}" rel="noreferrer">${escape(label)}</a></li>`).join('\n')}</ul>
</main>
<footer class="site"><div class="wrap"><p><a href="../index.html">All family rules</a></p><p>These pages send nothing about you. No cookies, no trackers, no outside scripts or fonts.</p></div></footer>
</body>
</html>
`;
}

const pages = new Map([
  ['site/procedures/limits-checkup.html', page('Limits checkup', `<p>Plan this on a quiet day, with someone you choose if you want.</p>
<p class="rule">Ask your providers what they offer. This checklist cannot change accounts, set limits or stop a payment.</p>
${paragraphs(LIMIT_STEPS)}
<h2>Review again</h2><p>Review when your phone, bank or needs change. Keep this sheet private. Never write passwords or PINs on it.</p>
<p>Date reviewed:<span class="write-line"></span></p>`, GUIDE_SOURCES.slice(2))],
  ['site/procedures/after-a-scam.html', page('Get help after a possible scam', `<p class="rule">Contact whoever handled the payment now. Use a number on your card or statement, or their own app. Ask if they can stop, recall or reverse it. There is no promise of recovery.</p>
<p>If someone is in danger now, call your local emergency number. Call someone you choose for help. This page alerts no one.</p>
<h2>How did you pay?</h2><ul>${Object.values(PAYMENT_HELP).map((text) => `<li>${escape(text)}</li>`).join('\n')}</ul>
${RESPONSE_STEPS.map((s) => `<h2>${escape(s.title)}</h2><p>${escape(s.text)}</p>`).join('\n')}
<h2>My timeline</h2><p>Keep case numbers and receipts safely. Do not write passwords, PINs, pair secrets or full account numbers here.</p>
<p>Date and time:<span class="write-line"></span></p><p>Who I contacted and what happened:<span class="write-line"></span></p>
<p>Next step and case reference:<span class="write-line"></span></p>
<h2>US reports</h2><p><a href="https://www.ic3.gov/">FBI internet crime reports</a> · <a href="https://reportfraud.ftc.gov/">FTC scam reports</a> · <a href="https://www.identitytheft.gov/">Identity recovery plan</a></p>
<p>Do not wait for a report before calling the payment provider.</p>`, GUIDE_SOURCES.slice(0, 2))],
]);
let failed = false;
for (const [path, content] of pages) {
  if (process.argv.includes('--check')) {
    let current;
    try { current = readFileSync(path, 'utf8'); } catch { /* Report missing output below. */ }
    if (current !== content) { console.error(`${path} is out of date; run npm run guides:write`); failed = true; }
  } else writeFileSync(path, content);
}
if (failed) process.exitCode = 1;
else console.log(`${pages.size} printable guides ${process.argv.includes('--check') ? 'match' : 'written from'} the offline app advice.`);
