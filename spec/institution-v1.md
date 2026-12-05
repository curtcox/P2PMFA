# Institution pairing profile, version 1

Status: **draft for review** (2026-12-05). Master plan S12 and Phase 6 ("institution pairing").
This is a profile of [`protocol-v0.md`](protocol-v0.md): it adds **no new cryptography, message
or derivation**. It says how a bank, surgery, school office or business holds its side of many
pairs so that customers can check calls from it, and what the app does differently on that side.

Code: [`app/js/office.js`](../app/js/office.js) and [`app/js/screens/office.js`](../app/js/screens/office.js)
(office side), the `institution` label in [`app/js/relations.js`](../app/js/relations.js)
(customer side). Tests: `app/js/office.test.js`, `app/js/relations.test.js`,
`tests/e2e/office.spec.js`.

## 1. Problem

Codes in protocol v0 belong to two people. A customer who pairs with "Ms Ortiz at the bank" loses
the pair when Ms Ortiz leaves, and cannot check the colleague who calls instead. Meanwhile the
largest reported losses involve fake institutions (threat model B13; scenario
[`fake-bank.md`](../docs/scenarios/fake-bank.md)). The procedures (call back on the number on
your card; never move money to "keep it safe") are the defence today. This profile adds a check
that works when the real institution calls.

## 2. Roles

| Role | Device | Holds |
|------|--------|-------|
| Office | An *office device* that stays at the institution's premises, set up with the office's name | One pair per customer |
| Staff member | Uses the office device; never holds customer pairs on a personal phone | A name typed per tab, for the log |
| Customer | Their own phone with the ordinary app | One pair with the office, labelled "My bank or a company I use" |

Pairing is ordinary protocol-v0 pairing (§3), done in person at the office, normally by camera.
Either side may be A or B. The office device's own name (what it shows the customer during
pairing) is the name customers know it by.

## 3. Customer side

1. The pair is labelled `institution` in its details. The label is local, changes only the
   advice shown and never enters a derivation (as for every S12 label).
2. The advice says: staff change, and anyone who really works there can say the words; when they
   contact you, ask for their words before anything else; if they cannot, hang up and call the
   number on your card or statement; a real bank never asks you to move money to keep it safe,
   buy gift cards or crypto, or read out a code; for money, also ask the special question.
3. Everything else is unchanged: everyday codes (§4), the special question (§5), refresh (§6).

## 4. Office side

An office device is an ordinary app install with an office name saved under `#/office`.

1. **Staff name before words.** Before any check screen (show our words, check a customer, ask
   or answer the special question, refresh), the person using the device types their name. It is
   kept in `sessionStorage` for that tab only and can be changed from the pair screen ("Not
   you?"). The name is not authentication; it labels the log.
2. **Log.** Every check the office device records carries the staff name. Showing the office's
   own words is recorded too (`kind: "shown"`). The office screen lists the log newest first and
   can make a plain-text copy only when someone taps to save it. The log is the pairs' ordinary
   check history: it is removed with a pair, and it is honest about its limits (typed names, and
   anyone who controls the device can change it).
3. **Relay question.** When a customer gives the office two challenge words, the office device
   shows the kind of request and asks: "Did someone at *office* contact *customer* about *kind*
   today?" Only "Yes, we did" shows the response words. "No, or I do not know" reads no words and
   tells the staff member to end the call, call the customer back on the number in their file,
   tell them nobody here contacted them, and tell the fraud or security team. This is the
   institution form of the relay defence in protocol §5: an impersonator who relays a customer's
   challenge to the real office meets a staff member who can check whether anyone there called.
4. **Proving first.** The office screen states the rule from protocol §4: whoever makes contact
   proves first, so staff read the office's words before asking the customer anything.
5. **Device lock.** The office screen links to device unlock (A8) and says plainly that anyone
   who picks up an unlocked office device can read every customer's words.

Turning office mode off removes the office name and the tab's staff name and hides the log
screen; pairs and their history stay until deleted.

## 5. Procedures for the institution

- Keep the office device on the premises. Do not let staff pair customers on personal phones.
- When a staff member leaves, nothing changes for customers. If an office device is lost, or a
  departing person may have copied its data, refresh each customer pair together (protocol §6) or
  pair again; tell customers to expect it, in person or by post, never by a call that asks them
  to act at once.
- A customer who leaves deletes the pair; the office deletes its side.
- Before reading the office's words, a staff member checks that the customer is someone the
  office means to contact. Codes are not a substitute for the institution's own identity checks
  of the customer.

## 6. Security notes

- **Concentration.** One office device holds many pair secrets. Theft of an unlocked device
  exposes every customer's codes until refresh. Mitigations: device lock, premises-only use,
  refresh after loss. A hardware-backed institution service (HSM, staff sign-in, central audit)
  is the natural next step for large institutions and is out of scope for this static app.
- **Insiders.** Any staff member with the office device can produce the office's words. That
  matches what the customer is told ("anyone who really works there"), and the log records who
  did it, by typed name only.
- **Customer impersonation.** A scammer who calls the office pretending to be the customer cannot
  answer the office's checks without the customer's phone; the office's normal identity checks
  still apply.
- **Remote pairing** with an institution (by post or text) gets the lower `remote` trust label
  as in protocol §3. A fake "bank" can pair remotely with a victim; the in-person rule and the
  advice to call the number on the card remain the defence.
- No message, field or derivation is added, so an office device and a customer device interoperate
  with any protocol-v0 implementation.

## 7. Not yet

- An institution-run service holding pair secrets in an HSM, with staff sign-in and central audit.
- A signed "this pair is with an institution" hint carried in pairing messages (would need a
  protocol change and review; today the customer chooses the label).
- Usability tests with real branch staff and customers (owner work).
