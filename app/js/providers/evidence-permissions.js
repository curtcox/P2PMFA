/** Receipt recovery never requests a write grant or a new circle approval. */
import { audiences } from '../services.js';
import { operationGrants, operationResource } from './hashbin-operation.js';

// A distinct bounded allowance prevents the frame reusing the broader publishing credential.
export const evidenceRecoveryGrants = intent => [{ ...operationGrants(intent)[1],
  limits: { spend_usd_per_month: 0.01, uses: { count: 20, per: 'total' } } }];
export function verifiesEvidenceRecovery(connection, intent) {
  const grant = connection?.grants?.[0], cap = grant?.limits?.spend_usd_per_month;
  return JSON.stringify(connection?.audiences) === audiences('hashbin') && connection.grants.length === 1 &&
    Object.keys(grant || {}).sort().join(',') === 'actions,limits,resources' &&
    JSON.stringify(grant.actions) === '["hashbin:uploads:read"]' && JSON.stringify(grant.resources) === JSON.stringify([operationResource(intent)]) &&
    Object.keys(grant.limits || {}).sort().join(',') === 'spend_usd_per_month,uses' && Number.isFinite(cap) && cap >= 0 && cap <= 0.01 &&
    Object.keys(grant.limits.uses || {}).sort().join(',') === 'count,per' && grant.limits.uses.per === 'total' &&
    Number.isSafeInteger(grant.limits.uses.count) && grant.limits.uses.count >= 1 && grant.limits.uses.count <= 20;
}
