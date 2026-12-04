/** Receipt recovery never requests a write grant or a new circle approval. */
import { operationGrants, operationResource } from './hashbin-operation.js';

export const evidenceRecoveryGrants = intent => [operationGrants(intent)[1]];
export function verifiesEvidenceRecovery(connection, intent) {
  const grant = connection?.grants?.[0], cap = grant?.limits?.spend_usd_per_month;
  return JSON.stringify(connection?.audiences) === '["hashbin.org"]' && connection.grants.length === 1 &&
    Object.keys(grant || {}).sort().join(',') === 'actions,limits,resources' &&
    JSON.stringify(grant.actions) === '["hashbin:uploads:read"]' && JSON.stringify(grant.resources) === JSON.stringify([operationResource(intent)]) &&
    Object.keys(grant.limits || {}).join(',') === 'spend_usd_per_month' && Number.isFinite(cap) && cap >= 0 && cap <= 0.01;
}
