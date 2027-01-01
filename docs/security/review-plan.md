# Plan for the three independent reviews

For the owner to approve (`^review-planning`, 2026-12-31). It covers P2PMFA (`^D8`), devicebasedauth.org
(DBA, `^L12`) and notjustme.us (`^PL5`): one shortlist of reviewers, three separate scopes. **Nobody
has been contacted and nothing has been spent.** Facts about reviewers come from their own sites, read
on 2026-12-31; none of the firms publishes a price.

## What to decide

1. **The order.** Suggested: P2PMFA's protocol, then notjustme's core, then DBA.
2. **Who to ask for a quote.** Suggested: Defuse Security and Symbolic Software for the first two,
   Cure53 as well for DBA.
3. **Whether to apply to NLnet**, which could pay for work and, for its grantees, an audit.
4. **The most you would spend** on the first review. Put the number in the request for a quote, so
   that the reviewer can say what fits in it.

## Why this order

| | P2PMFA | notjustme.us | DBA |
|---|---|---|---|
| Task | `^D8` | `^PL5` | `^L12` |
| What waits for it | The Internet-Draft (`^submit-draft`) and leaving beta | Open sign-up (`^PL7`) and billing | Nothing built is blocked; it is the base the others stand on |
| Code in the core scope, without tests | about 800 lines | about 3,400 lines in `packages/core`, 5,600 in `src/` | about 5,500 lines in `packages/verify`, 1,200 in `src/auth`; 42,700 in all of `src/` |
| Kind of review | Protocol design on paper, small code | Cryptographic design and code | Web application, authorization logic, token formats |
| Written packet | Spec, vectors, Python reference, questions | [Ready](https://github.com/curtcox/not-just-me/blob/main/docs/security/external-review.md), with six questions | Spec and a long self-review; no packet yet |

P2PMFA is the smallest and its questions are about a design that gets harder to change once other
people implement it. notjustme protects secrets that cannot be recovered after a mistake, so its
review should finish before strangers can sign up. DBA is the largest and the most like an ordinary
web service, so it needs a narrow scope, or the time goes into reading code.

A finding in DBA can affect the other two. Ask each reviewer to treat DBA as working as documented,
and say so in the report.

## The scopes

Each review gets a commit, fixed on the day it starts. Out of scope for all three: Cloudflare, tally,
denial of service, and anything against live services or other people's accounts.

### P2PMFA: the protocol

- **In:** [`spec/protocol-v0.md`](../../spec/protocol-v0.md), the Python reference and vectors,
  `app/js/core/`, pair storage, device unlock and the service worker.
- **Asked** (spec §8): is the commitment construction sound? Is 14 bits enough for the challenge, and
  24 for a confirmation? Can a live relay, a reused challenge or a rolled-back refresh pass a check?
  What does a stolen phone give?
- **Left for later:** online alerts, circles, the guarded line, and encrypted notes, unless they fit.
  A review of the first version does not cover them, and the site must not suggest it does.
- The full list is under "External security review (D8)" in [owner-checks.md](../owner-checks.md).

### notjustme: the core rules and the vault's checks

- **In, in this order:** `packages/core`, the vault's checks in `src/vault/` and `src/auth.js`, then
  the browser app, the time witness, and billing with duress. The review page ranks them, so a
  shorter review stops at the second.
- **Asked:** its six questions. First **N1**: can a vault that kept sealed nonces get a second signature?
- **Out:** DBA's verifier and tally's client, which are unchanged copies.

### DBA: issuing, revoking and verifying

- **In:** `packages/verify` (JavaScript; the Python and Go ports must agree on the vectors), issuance,
  delegation, revocation and status lists, online `/authorize`, gates, recovery, and the OAuth and
  OIDC consent pages.
- **Asked:** can a device gain a grant its owner did not approve, by delegation, renewal, key rotation
  or an API key? Can a revoked credential be used past the documented delay? Can recovery or a first
  passkey be used to take an account? Are the "Known limits" in the self-review stated honestly?
- **Out:** vendor integrations that are switched off, the command line's peer and relay modes, docs and samples.
- **Before asking for a quote:** write a packet like notjustme's from `docs/security/review-log.md`.

## The shortlist

| Reviewer | Fits | What its site says | Ask |
|---|---|---|---|
| [Defuse Security](https://defuse.ca/software-security-auditing.htm) (one person) | P2PMFA, notjustme | Specializes in cryptographic protocols and implementations. Daily rate, usually 10 to 25 days to start, with about two days to check fixes. Reduced rates for open source. Publishing is the client's choice | Would a shorter first review of an 800-line protocol suit? |
| [Symbolic Software](https://symbolic.software/) | P2PMFA, notjustme | Reviews threat model, protocol design and cryptographic code; a senior cryptographer leads each. Shows public reports | Experience with low-entropy codes that people compare |
| [Cure53](https://cure53.de/) | DBA, notjustme's browser app | Web applications, JavaScript, cloud infrastructure and cryptography. Publishes reports when the project asks | Can one team cover the token format and the web application? |
| [Least Authority](https://leastauthority.com/security-consulting/) | notjustme | Audits cryptographic protocols and distributed systems, TypeScript included. Mostly blockchain and finance clients. Publishing optional | Recent threshold or secret-sharing work outside blockchains |
| [Trail of Bits](https://trailofbits.com/services/software-assurance/cryptography) | notjustme, DBA | Offers a cryptographic design assessment; many public reports | Whether work this small is taken on |
| [Radically Open Security](https://www.radicallyopensecurity.com/) | DBA; any, through NLnet | A nonprofit consultancy. It does the audits NLnet offers its grantees | Price outside a grant |

**Paying for it.** [NLnet](https://nlnet.nl/funding/) gives open source projects €5,000 to €50,000
at cost, with a deadline on the 3rd of every odd month: the next one that leaves time to write is
**2027-03-03**. All three repositories are MIT-licensed, which its terms need. Depending on the
fund, grantees may get a security audit from Radically Open Security, while places last. A grant pays for work on the
project, so a proposal should be for P2PMFA's protocol and its second implementation, with
the audit as its last step. Check each fund's theme and who may apply before writing.

Not on the list: anyone who only runs scanners or penetration tests against a live site. All three
questions are about design.

## What to ask every reviewer for

- A fixed number of days and a price, for the scope above and for the first half of it alone.
- Who does the work, and two public reports by the same people.
- Findings with severity, steps to reproduce and a suggested fix; private until fixed.
- One check of the fixes, included in the price.
- Agreement that the report, or a summary they approve, can be published with the commit it covers.
- Dates. Nothing starts before 2027-03-27, when the three tasks come back.

## Steps, if you approve

1. Claude writes DBA's packet and brings P2PMFA's together on one page (no cost, no contact).
2. Claude drafts one request per reviewer. You read them, and you send them.
3. You compare the quotes and choose. You sign and pay.
4. Claude prepares the commit, answers technical questions through you, fixes what is found with a
   test for each, and logs it in each repository's review log.
5. `^D8`, `^PL5` and `^L12` are ticked only when no high or critical finding is open.
