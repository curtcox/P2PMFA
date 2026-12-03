# Phase 2 service integration checks

`npm run test:phase2` starts real local DBA, HashBin, Cronly and SubEtha Workers. It uses
disposable prepaid test credit, actual authorization-code/PKCE account links, Durable Objects,
alarms and queues. It does not contact production services, send SMS, call anyone, or enable
network features in the identity app. No production account or provider key is required.

## Reproduce

Use clean checkouts at the full commits in `scripts/phase2-revisions.json`. The runner checks
each HEAD and rejects tracked changes before starting. The DBA and Cronly features currently
live on `codex/p2pmfa-circle-waits` and `codex/p2pmfa-one-shots`; they are not deployed.
Do not move your main checkouts just to run this test; separate worktrees are suitable.

Install dependencies in the siblings first:

- DBA, HashBin and Cronly: `npm ci` in each checkout.
- SubEtha: `pnpm install --frozen-lockfile` and `pnpm build` (pnpm 10.28.0).

By default the checkouts are siblings named `device-based-auth`, `hashbin.org`, `cronly` and
`subetha`. Select different paths with `DBA_DIR`, `HASHBIN_DIR`, `CRONLY_DIR` and `SUBETHA_DIR`:

```sh
DBA_DIR=/path/to/dba-worktree CRONLY_DIR=/path/to/cronly-worktree npm run test:phase2
```

Node 22+ and permission to listen on loopback ports are required. The default eight-port block
is 18870–18877; select another with `-- --port-base 19870`. An occupied port aborts startup and
leaves existing servers alone. Worker processes, registries and storage belong to this launch;
success, failure and handled interrupts terminate its process groups and remove its temporary
directory. The runner supplies an empty environment file and a minimal environment, preventing
the siblings' `.dev.vars`, `.env` and ambient production credentials from being loaded.

The separate `Phase 2 local integration` CI workflow installs those exact pinned revisions and
runs the same command. Updating a pin requires rerunning the scenario. The ordinary app tests
continue to run independently and need no sibling checkouts.

## What it verifies

1. The protected person and two other DBA accounts consent to target-bound invitations.
   An invitation cannot be accepted by the other helper; ordinary deletion cannot erase an
   active circle. Account links use actual OIDC/PKCE, not fictional joined summaries.
2. A device-bound credential requests online DBA authorization. The owner cannot approve;
   one helper cannot satisfy two approvals. Even with both approvals, the server wait remains.
3. A Cronly server job enrolls through DBA with a publish grant restricted to one SubEtha topic.
   A real one-shot alarm and queue publish an invented reminder. A separate, explicitly allowed
   SubEtha account reads exactly one message from the private topic. Scheduling retries reuse
   one identity; cancelling another reminder produces no second message or run.
4. Cancelling a reminder and successfully delivering another both leave the DBA action pending.
   Only the authoritative DBA decision becomes eligible at the stored server deadline. A fresh
   request can be vetoed; the earlier quorum and reminder cannot authorize it.
5. Removing a helper requires a durable announcement in both consenting accounts' DBA inboxes
   and a deadline at least 24 hours later. The old roster stays in force. Stopping disclosure
   is immediate without shortening that deadline or removing approval authority. Cancelling
   the weakening preserves the stronger policy.

The timed local inbox read is bounded at two minutes. This is automated API receipt evidence,
not proof that a person was reached or read an alert. The scenario does not wait a real day
for removal activation; DBA's own boundary/restart tests cover that transition.

## Still required before online protection

The app still has no provider setup, online consent or transport. Its sharing stop guard has
not been joined to these services. The reminder contains invented plaintext without private
request details; this test does not implement the A4 signed encrypted presence-check protocol
or the intended end-to-end encrypted alert transport.

The scenario queries DBA authorization directly; it does not execute a protected HashBin
operation or prove that a service cannot switch to an unprotected account, credential or
recovery route. HashBin is running for real discovery and linking; its enforcement integration
remains separate work. Likewise, an inbox read is not an approval, a human acknowledgement,
push delivery, SMS delivery or the plan's staged-call exit test. Do not mark Phase 2 complete
from this checkpoint. Production service merges/deployments, the app integration and the
owner-run two-minute call exercise remain pending.
