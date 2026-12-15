import { describe, expect, test } from 'vitest';
import { approvalGrants, routeGrants } from '../../app/js/alert-grants.js';
import { coversSubethaRequest } from '../../app/js/providers/dba-frame.js';

const send = { topic: '@me/to_sam', actorHandle: 'me', purpose: 'send' };
const inbox = { topic: '@me/inbox', actorHandle: 'me', purpose: 'receive', topology: 'receiver-inbox' };
const read = { topic: '@sam/to_me', actorHandle: 'me', purpose: 'receive' };
const saved = (...bindings) => bindings.map(binding => ({ binding, background: false }));
const grant = (actions, ...resources) => ({ audience: 'subetha.us', actions: actions.map(a => `subetha:${a}`), resources, limits: { spend_usd_per_month: 0.10 } });
const short = { foregroundOnly: true, monthlyDollars: 0.10 };

/** DBA's reuse rule (its spec/frame.md §6.2): one approved group must cover each requested group. */
const dbaReuses = (stored, requested) => requested.every(want => stored.some(have =>
  want.actions.every(a => have.actions.includes(a)) && want.resources.every(r => have.resources.includes(r)) &&
  have.limits.spend_usd_per_month >= want.limits.spend_usd_per_month));

describe('one approval for every saved route', () => {
  test('every short page asks for the same thing, so switching direction reuses the approval', () => {
    const routes = saved(send, inbox, read);
    const asked = routes.map(route => approvalGrants(route.binding, routes, short));
    expect(asked[0]).toEqual([grant(['subscribe'], '@me/inbox'), grant(['subscribe'], '@sam/to_me'), grant(['publish', 'subscribe'], '@me/to_sam')]);
    expect(asked[1]).toEqual(asked[0]); expect(asked[2]).toEqual(asked[0]);
  });

  test('a full-setup approval covers every short page, and background permission survives them', () => {
    const routes = saved(send, inbox, read), full = approvalGrants(send, routes, { monthlyDollars: 1 });
    expect(full[0].actions).toEqual(['subetha:subscribe', 'subetha:notify']);
    for (const { binding } of routes) expect(dbaReuses(full, approvalGrants(binding, routes, short))).toBe(true);
    const on = [{ binding: inbox, background: true }, ...saved(send)];
    expect(approvalGrants(send, on, short)[0]).toEqual(grant(['subscribe', 'notify'], '@me/inbox'));
    expect(approvalGrants(inbox, on, short)).toEqual(approvalGrants(send, on, short));
  });

  test('a single route asks for nothing more, and each page needs only its own route', () => {
    expect(approvalGrants(read, saved(read), short)).toEqual([grant(['subscribe'], '@sam/to_me')]);
    expect(approvalGrants(send, [], short)).toEqual([grant(['publish', 'subscribe'], '@me/to_sam')]);
    const narrowed = { grants: [grant(['publish', 'subscribe'], '@me/to_sam')] };
    expect(coversSubethaRequest(narrowed, routeGrants(send, { monthlyDollars: 0.10 }))).toBe(true);
    expect(coversSubethaRequest(narrowed, routeGrants(read, { monthlyDollars: 0.10 }))).toBe(false);
  });
});
