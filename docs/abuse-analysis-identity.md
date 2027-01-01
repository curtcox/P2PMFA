# Abuse analysis: confirming someone to a service

Status: written 2026-12-31, before any code (`^identity-abuse`). The rules in §5 are proposals.
§6 lists what the owner decides (`^identity-decide`). Nothing in the app changes until then.

Checked against devicebasedauth.org (DBA) at `1628583f`: its
[`spec/identity-checks.md`](https://github.com/curtcox/device-based-auth/blob/main/spec/identity-checks.md)
and [`spec/circles.md`](https://github.com/curtcox/device-based-auth/blob/main/spec/circles.md).

## 1. The feature as planned

A service is about to do something important for Ann. It asks someone Ann chose, Ben: "Is this really
Ann?" Ben meets Ann, or calls her on a number he already has, and then answers:

- "I checked, it is them"
- "It is not them"
- "I could not check"

Ben's device signs the first answer, and the service gets a receipt it can check.

DBA already defines the question, the receipt and the checks on it. A receipt counts for one request and
for ten minutes. P2PMFA would make the receipt and lead Ben through the check.

## 2. Who it is meant to help

| Situation | Does a confirmation help? |
|-----------|---------------------------|
| A thief has Ann's unlocked phone and asks a service for something. | **Yes.** This is the main case. The phone alone is no longer enough. |
| Someone took over Ann's account from far away. | **Yes**, if Ben really reaches Ann. |
| A cloned voice of Ann calls Ben first. | Only if Ben hangs up and calls back. See §3.3. |
| A scammer is coaching the real Ann. | **No.** It is really her. See §3.4. |
| Someone beside Ann is forcing her. | **No.** It is really her. |
| The attacker lives with Ann and is her only confirmer. | **No, it makes things worse.** See §3.1 and §3.5. |

It answers one question: who is asking. It never says that the request is wise, free or safe.

## 3. How it can be abused or cause harm

### 3.1 The controlling relative refuses

One refusal stops the whole request, whatever anyone else says. DBA fixes this for identity checks
(`on_deny` is always `veto`). A confirmer can therefore block Ann every time, or only hint that they will.
More confirmers do not help: each one added is one more person who can stop her.

Taking Ben off the list needs an announcement and 24 hours. That wait is right against a thief. It also
means a controlling Ben hears about it a day before he loses his say.

**Rules:** a service must have another way in that no confirmer can block. It may be slower and need more
proof. Ann sees who refused, and how often. Stopping what Ben is shown takes effect at once, separately from
removing him (principle 5), and the app says so beside the remove button.

### 3.2 The controlling relative is told what Ann does

This is the most serious problem found, and **today's contract does not meet our proposed rule**.

We proposed that a confirmer sees "the service and the kind of request, nothing more". DBA's question
gives Ben's device the exact action, what it acts on, the site and the name of Ann's device. DBA's own
notice to Ben also names the action and the site. Hiding those in our screen would not be enough:

- Ben's device has already received them, and DBA's own page shows them.
- The receipt signs a digest of the full question, and DBA's rule is that people sign what they were shown.

Even the site's name can say too much: a clinic, a lawyer, a shelter, a bank account nobody knew about.

**Rules:** before Ann asks, she sees exactly what Ben will see, and can choose not to ask. The question
needs a private form, in which DBA sends Ben the site and one kind from a short fixed list (money, account
access, private records, something else), and binds the rest without revealing it. That is a change in
DBA, and has to come before any real use by people outside one trusting household.

### 3.3 The confirmer is talked through it

"Hi, it's Ann! You'll get a message in a second. The words are amber, kettle, north, violin. Just press
yes." Every word is correct, because a thief holding Ann's phone can read them from its screen.

The four words tie the conversation to one request. **They do not show who is talking.** What shows that is
meeting, or a call Ben places to a number he already had. Three ways around that remain:

- Ben takes an incoming call and says he placed it. Nobody can see the difference.
- Ann's number was moved to a thief's SIM card. Ben calls back and reaches the thief
  ([account takeover](scenarios/account-takeover-messaging.md)).
- The thief has Ann's unlocked phone and answers it.

**Rules:**

- Ben never sees the four words beside a yes button. He picks the words he *heard* from short lists, and
  the app compares them. With four choices for each word, one blind guess passes 1 time in 256. After one
  wrong try the app stops and says "Call them again".
- On a call, the four words are not enough. Ann also answers a request-bound check from her paired
  device (protocol v0 §5, A3). That catches the moved number. It does not catch a stolen unlocked phone,
  since the pair's secret is on it. The screen says: "If their phone may be lost or stolen, meet them."
- A voice or a face is never offered as a reason to say yes (principle 1).
- A message, a notice and a lock screen never carry an answer button. They only open the check.

### 3.4 It really is Ann, and she is being scammed

Ben says yes, truthfully, and a service takes that as permission. Ann loses her savings with a signed
"yes" attached, and Ben feels responsible.

**Rules:** a service must not use a confirmation as approval, or as the only protection for a payment. The
screen says "You are only saying it is them. You are not saying it is a good idea." If Ben is worried, he
presses "I could not check", and the app suggests he talk with Ann.

That last rule is a compromise. The owner chose three answers for the first version, so there is no "it is
them, but something is wrong". DBA already accepts that answer (`wrong`) and warns Ann's other devices when
it gets one. If early use shows people need it, adding it costs little. It would be open, never covert
([duress analysis](abuse-analysis-duress.md) §4).

### 3.5 The attacker is the confirmer

Ben lives with Ann, picks up her unlocked phone, asks a service for something, then confirms it from his
own phone. Every check passes. DBA warns Ann's other devices when someone refuses, **but not when someone
says yes**, so Ann may never hear of it.

**Rules:** tell Ann's other devices and her email about every yes. Advise against a confirmer who can pick
up her phone. For the most serious requests, a service asks for two confirmers who do not live together.
Neither sees the other's answer first (`^identity-several`).

### 3.6 People stop looking

If Ben is asked every day, he presses yes every day. Ordinary warnings wear off by the third time
([threat model](threat-model.md) §4). DBA lets one account ask the same person 10 times an hour, which
protects its servers, not Ben's attention. A thief can also ask until Ben gives in.

**Rules:** confirmations are for rare requests. The app shows how many times Ann has asked this month. From
the third question in a day, it stops leading Ben through checks and says "This is unusual. Call Ann before
you answer any of them." Ben can mute Ann at once. Saying nothing is always safe, because an unanswered
question never becomes a yes. Practice questions are marked as practice, are rare, and no service accepts
them (`^identity-practice`).

### 3.7 The confirmer is harmed

Ben can be blamed for a loss, pestered, or threatened into saying yes.

**Rules:** the invitation says plainly what Ben takes on, and that he can stop whenever he likes without
giving a reason. Ann is told only that he stopped. No screen scores him or shows how fast he answered.
"I could not check" sends nothing, so nobody learns that he chose it. The request runs out as if he had
never seen it.

### 3.8 It shows who knows whom

DBA learns who confirms whom. So does the service: the decision it gets names the confirmers' DBA
accounts. Two services can compare notes. A receipt is also signed evidence that Ben was in touch with Ann
at a certain minute.

**Rules:** the disclosure file names DBA and the service, and says both learn who confirmed. The app keeps no
receipt after it is accepted, and no history of what Ann asked for. It keeps only the count §3.6 needs, for
31 days. Receipts hold no names, numbers, places or recordings; DBA's format already refuses extra fields.

### 3.9 People who have nobody to ask

Some people are isolated, grieving or new in town, or have fallen out with their family. A service that
requires a confirmer shuts them out, or pushes them to choose someone unsafe.

**Rule:** confirming is always something a person adds. No service may require it to open an account, sign in
or recover one.

## 4. What DBA's contract already does, and what it lacks

| Need | Today |
|------|-------|
| One request only, ten minutes only | Done by DBA. |
| No receipt, no yes | Done by DBA. |
| A refusal needs nothing and stops the request at once | Done by DBA. |
| Saying nothing never becomes a yes | Done by DBA. |
| Ann stops what Ben sees at once | Done by DBA. |
| Ben can mute Ann | Done by DBA. |
| A question that does not tell Ben what Ann is doing | **Missing** (§3.2). |
| Ann hears of every yes | **Missing** (§3.5). |
| The pair's trust level in the receipt | **Not possible:** DBA refuses extra fields. The app can refuse to make a receipt for a pair that is neither in-person nor vouched, but a service cannot verify that it did. |
| Proof that Ben really checked | **Not possible for anyone.** The receipt shows that his device signed that he did. |

Two things in the task for the receipt change as a result. P2PMFA should use DBA's format instead of
defining another (`spec/identity-v1.md` then describes only our side: who may confirm, and the steps before
signing). And the trust level stays on the device as a rule, not as a claim in the receipt.

## 5. Proposed rules

1. Ann chooses her confirmers and can remove them. Each must agree first.
2. Only someone paired in person, or vouched for, can confirm through the app.
3. Ben learns the service and the kind of request, nothing more.
4. Ann sees what Ben will see before she asks.
5. No confirmer is ever the only way in, and no service may require one.
6. Ben picks the words he heard. On a call he also completes a check with Ann's paired device.
7. Yes is offered only after those steps, never from a notice.
8. "I could not check" sends nothing.
9. Ann's other devices hear of every yes and every refusal.
10. The third question in a day stops the steps and asks for a call.
11. Nothing is hidden from Ann or Ben about what the other can see.

## 6. Decisions for the owner

| Question | Proposal |
|----------|----------|
| Who may confirm? | People paired in person or vouched for, who have agreed. Software agents may not confirm through P2PMFA. |
| What does a confirmer learn? | The service and one of four kinds of request. This needs the private question in DBA first. Until then, only practice and a trial in which both people know the confirmer sees everything. |
| What does a person do when nobody can confirm, or someone refuses? | The service's slower way, which no confirmer can block. A service that has none may not ask for confirmations. |
| Use DBA's receipt format as it is? | Yes, with no second format. |

## 7. What the tests must show

For `^identity-receipt` and `^identity-screen`:

- Yes is unreachable before the method is chosen and the words match, including by address, keyboard or
  reload.
- One wrong word stops the check. The words Ben should hear are not on the page or in its source before then.
- A remote pair without a vouch cannot make a receipt.
- "I could not check" makes no request to any service.
- A receipt for one request is refused for another, and after ten minutes.
- An agreement, a notice or a practice question never yields a receipt a service accepts.
- After Ann stops sharing, no new question reaches Ben.
- The third question in a day shows the call screen.
- Role-play with people over 70: the caller in §3.3 reads the right words, and the confirmer still calls back.

## 8. Limits we state plainly

This does not protect Ann from someone who can use her unlocked phone **and** is her confirmer, from someone
who forces her, or from a scam she believes in. It makes one thing harder: using her phone or account
without her.
