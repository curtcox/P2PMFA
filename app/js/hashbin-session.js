/**
 * One DBA-approved connection from this page to the person's own HashBin account, for exactly
 * one saved item: a practice, an encrypted file or an account circle. DBA keeps the credential;
 * this module keeps none. Callers show the disclosure and get consent first (sharing.allow), and
 * call replaceDbaPermission() before connecting.
 */
import { FEATURES } from './disclosures.js';
import { createAccountCircle, bindingGrants, verifiesBindingConnection } from './providers/account-circle.js';
import { circlePracticeApproval, circlePracticeGrants, createCirclePolicy, verifiesCirclePracticeApproval } from './providers/circle-policy.js';
import { openDbaFrame } from './providers/dba-frame.js';
import { evidenceRecoveryGrants, verifiesEvidenceRecovery } from './providers/evidence-permissions.js';
import { createHashbinOperation, operationGrants, verifiesOperationApproval } from './providers/hashbin-operation.js';
import { audience } from './services.js';
import { sharing } from './sharing.js';

export { stopAlertConnections as replaceDbaPermission } from './background-alerts.js';

/** Publishing can wait on a circle for up to five minutes. */
const REQUEST_TIMEOUT = 310000;

/** `gate` is set only when this connection may also read that circle's current policy. */
async function connect(container, { feature, grants, verify, gate, signal }) {
  const client = await sharing.run(feature, ({ signal: consent }) => openDbaFrame(container, grants, {
    signal: AbortSignal.any([signal, consent]), audience: audience('hashbin'), requestTimeout: REQUEST_TIMEOUT,
    ...(gate ? { circlePolicyGate: gate } : {}), validateConnection: verify,
  }));
  const request = (url, options) => client.request(url, options);
  const policy = createCirclePolicy({ feature, request });
  return { request, base: {
    disconnect: () => client.disconnect(),
    /** Reads the circle now. Throws unless it still matches `expected`, an earlier check. */
    checkCircle: (circleGate, expected, options) => policy.check(circleGate, expected, options),
  } };
}

/** What each kind of publishing asks DBA for. Recovery reads the saved receipt and cannot publish. */
const PUBLISHING = {
  practice: {
    feature: FEATURES.practicePublish,
    recovery: (item) => ({ grants: operationGrants(item), gate: item.gate,
      verify: (connection) => verifiesCirclePracticeApproval(connection, item) || verifiesOperationApproval(connection, item) }),
  },
  evidence: {
    feature: FEATURES.evidencePublish,
    recovery: (item) => ({ grants: evidenceRecoveryGrants(item), verify: (connection) => verifiesEvidenceRecovery(connection, item) }),
  },
};

/**
 * Connects for one prepared practice or encrypted file. Publishes nothing by itself.
 * @param {'practice'|'evidence'} purpose
 */
export async function connectPublishing(container, item, { purpose, recovery = false, signal }) {
  const { feature, recovery: recoveryAccess } = PUBLISHING[purpose];
  const access = recovery ? recoveryAccess(item) : {
    grants: circlePracticeGrants(item), gate: item.gate, verify: (connection) => verifiesCirclePracticeApproval(connection, item),
  };
  const { request, base } = await connect(container, { feature, signal, ...access });
  return Object.freeze({ ...base, ...createHashbinOperation({ purpose, request }) });
}

/** Practices saved before receipts existed are checked by their public bytes, with no account. */
export const reconcileOldPractice = (item, options) => createHashbinOperation({
  request: () => { throw new Error('Connect this saved practice’s original account first.'); },
}).reconcile(item, options);

/** Connects for one saved account circle. `mode` is setup, review (read-only) or check (one update). */
export async function connectAccountCircle(container, setup, mode, { signal }) {
  const { request, base } = await connect(container, {
    feature: FEATURES.accountCircle, grants: bindingGrants(setup, mode), signal,
    gate: mode === 'setup' ? setup.gate : null, verify: (connection) => verifiesBindingConnection(connection, setup, mode),
  });
  return Object.freeze({ ...base, ...createAccountCircle({ request }) });
}

/** Text of the exact permissions, to copy into or compare with DBA's approval page. */
export const publishingPermissions = (item) => JSON.stringify(circlePracticeApproval(item), null, 2);
export const accountCirclePermissions = (setup, mode) => JSON.stringify(bindingGrants(setup, mode).map(({ audience: _audience, ...grant }) => grant), null, 2);
