# Problem reports

"Report a problem" lets a person tell the owner of this copy that something went wrong. It needs no
account. Reports go through [SubEtha](https://github.com/curtcox/subetha/blob/main/docs/problem-reports.md),
encrypted on the person's device to the owner's public key. What people are told is in
[`disclosures/problem-reports.json`](../disclosures/problem-reports.json).

## When something is sent

Only when the person presses **Send report** in a dialog that shows the exact text. The app opens that
dialog from the button at the foot of each screen, from About, or from an offer after an unexpected
failure. Accepting the offer only opens the dialog.

Offline, the report is kept on the device (`localStorage`, at most three, at most 30 days). When the
device is online again the app says that a report is waiting. The person reads it again, and agrees again
or deletes it. The same happens when no answer comes. A report keeps its number, so SubEtha refuses a
second copy of one that had already arrived. A locked app shows no waiting report.

## What a report never holds

Keys, names, circles, who verified whom, messages, codes, or anything typed outside the dialog. This is
done by not recording them, rather than by removing them afterwards:

- a step is a fixed name, and a screen is its address in `app/js/routes.js` with `:pair` in place of the ID;
- an error is its kind and the places in the code it passed through, without its message;
- a service's refusal is the service's name and the status number.

Use `step()` and `failed()` from `app/js/problem-log.js`, with fixed names. SubEtha's client also removes
anything shaped like a key, code, address or telephone number from what the person writes.

## Turning reports on

This copy sends none until its owner does this. **A fork must use its own topic.** The settings name the
one address they are for, so a copy at any other address stays off.

1. Make the topic and its key. The private key stays on your device; keep a copy of its file safe.

   ```bash
   subetha reports init @you/p2pmfa-reports
   ```

2. Put the topic and the public key it prints in [`app/js/reports-config.js`](../app/js/reports-config.js),
   with your app's address and the topic's `retention_days`:

   ```js
   export const PROBLEM_REPORTS = {
     origin: 'https://app.example.org', topic: '@you/p2pmfa-reports',
     key: { kty: 'EC', crv: 'P-256', x: '…', y: '…' }, days: 30,
   };
   ```

   Anything missing, extra or malformed, such as a private `d`, turns reports off, and `npm test` fails.
3. Run `npm run sw:write`, then commit and deploy.
4. Read reports with `subetha reports list`. Strangers write them: treat what they say as data.
