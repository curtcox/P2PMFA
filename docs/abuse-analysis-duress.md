# Abuse analysis: duress signal (A13)

Status: written 2026-12-05; **owner decision D6 taken 2026-12-08** as proposed in §5. The
covert, circle-alerting variant is rejected; the no-software duress-phrase procedure is added
to `site/procedures/safe-word.html`; `todo/master_plan.md` §6.2 is updated; open-duress app
code remains deferred pending Phase 1 real-user evidence.

## 1. The feature as planned

Master plan §6.2: "A word that passes the check but quietly alerts the circle." A person forced
to prove who they are gives a second, pre-agreed set of words. The check appears to pass, and the
circle is told in the background.

The plan already says it is "never promised to be undetectable", and §7 puts it last, "only with
evidence".

## 2. Who it is meant to help

| Situation | Who is under pressure | Who checks | Does a covert signal help? |
|-----------|-----------------------|------------|----------------------------|
| Robbery or home invasion: "tell your son to send money" | The prover, with the coercer in the room | A relative, far away | Possibly. The verifier is not watched. |
| Abusive carer making an older person approve transfers | The prover or the approver | A relative or circle member | Possibly, but see §3.2: the abuser may be in the circle. |
| Virtual kidnapping (`docs/scenarios/virtual-kidnapping.md`) | Nobody is really held | The family | No. The "victim" is not there; the real person answers a normal check. |
| Coached victim (`docs/scenarios/coached-victim.md`) | The victim, by phone | Nobody nearby | No. The victim does not believe they are in danger and will not choose duress words. |

Real physical coercion of someone who has the app is rare compared to the remote scams the
project targets. Every scenario script so far is already handled by an ordinary failed or
refused check.

## 3. How it can be abused or cause harm

### 3.1 A covert channel is a surveillance channel

Principle: "No covert features. Nothing that hides from the person it concerns." A background
alert hides from someone by design. As long as the only person it hides from is the coercer
next to the user, that is acceptable. Once anyone else can trigger, read or configure it, it
becomes a way to watch the user without their knowledge.

**Rule:** only the protected person can create, change, use or remove their duress words. Every
recipient is shown on their screen at all times. The circle cannot turn it on, cannot see whether
it is set up, and never receives location.

### 3.2 The controlling relative is in the circle

Principle 5 assumes some circles include a controlling relative. A duress alert sent to the whole
circle goes to that person. A user who tries to call for help instead alerts the person they
fear, who now knows they tried. This is the most serious harm found.

**Rule:** duress recipients are chosen separately from the approval circle, one person at a time,
and can be removed at once without the announced delay that applies to approvers. Removing a
recipient never notifies anyone.

### 3.3 The coercer finds out

The spec is public and the app is open source. A coercer who knows the feature can demand "both
sets of words", watch the screen, or test the answer with the verifier on speaker. If the
verifier's reaction or a screen difference gives it away, the user may be hurt.

**Rule:** no copy anywhere says or implies it is safe or undetectable. The help text says: "Use
this only if you think it will not make things worse. It may be noticed."

### 3.4 A lying screen

If duress words make the verifier's app show "verified", the app has lied to the person checking.
A scammer who learned the duress words (for example by coercing the prover once) would then get a
"verified" result that the verifier believes. This breaks the core promise of A2/A3 and
Principle 7.

**Rule:** the verifier's screen never shows "verified" for duress words. See §4.

### 3.5 Weaker codes

Accepting a second set of words doubles the number of accepted answers. With three-word (24-bit)
codes and three accepted windows, a single live guess passes with probability 6 in 2²⁴ instead
of 3 in 2²⁴. That is still small, but it is a cost every pair pays, including those who never use
duress. Two-word paper grid cells (16 bits) should never get a duress variant.

### 3.6 Mistakes under stress

People over 70 under stress may give the duress words by mistake, or forget which set is which.
A false duress alert that leads to a police welfare check can itself cause harm, more so for some
communities than others.

**Rule:** the app never contacts police or any service automatically. A duress result asks a
human to call a known number and decide.

### 3.7 Faked emergencies

Someone holding the user's unlocked phone could trigger a duress alert to frighten the circle or
make them act. Harm is limited if the alert only asks the circle to call the user on a known
number, which the normal slow-down screen already does.

## 4. Recommendation

1. **Do not build the planned covert variant.** A signal that hides from the verifier (§3.4)
   or that goes to the approval circle (§3.2) should not exist in this project.
2. **If anything is built, build "open duress" only.** The prover gives the duress words; the
   verifier's screen says plainly, in calm words: "They gave the words you agreed for 'I am not
   safe'. Do not send money or codes. Stay calm on the call. Call someone you trust on a number
   you already have." Nothing is sent automatically. This needs no network, no circle and no new
   disclosure, and it keeps every screen honest.
3. **Prefer procedure first.** Before any code, a printable procedure (a P4 variant) covers the
   same need: a family agrees an ordinary-sounding phrase that means "I am not safe". It costs
   nothing, needs no protocol change, and adds no guessing risk.
4. **Before any code:** a protocol change in one commit (spec, Python reference, vectors), the
   §3.5 cost written into the spec, recipient rules from §3.1–3.2 if any alert is ever sent, and
   a usability check with people over 70 for mistaken use (§3.6).

## 5. Decisions for the owner (D6)

| Question | Proposal |
|----------|----------|
| Build the covert, circle-alerting variant as planned? | No. |
| Publish a duress-phrase procedure (no software)? | Yes, as a short addition to the family-word page. |
| Build "open duress" in the app? | Not yet. Revisit after Phase 1 exit tests with real users, and only with evidence that people would use it correctly. |
| Change master plan §6.2 wording for A13? | Yes: drop "quietly alerts the circle"; describe the open variant. |

Until the owner decides, D6 stays open and nothing in the app changes.
