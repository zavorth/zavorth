import type { ZavorthTransactionTypedConnectorDefinition } from '../../../../contracts/transaction/ZavorthTransactionConnectorContract.js';

/**
 * Connector definition for governed web and administrative actions.
 *
 * Kept in a dependency-free module so the connector registry can build its
 * default catalog without importing the connector implementation, which
 * depends on the registry wrapper and would form an initialization cycle.
 */
export const WEB_ACTION_TYPED_CONNECTOR_DEFINITION: ZavorthTransactionTypedConnectorDefinition = {
  id: 'zavorth.connector.web-action.typed',
  kind: 'web-action',
  displayName: 'Zavorth Web & Administrative Action Connector',
  trusted: true,
  enabled: true,
  supportedModes: ['dry-run', 'sandbox', 'live'],
  supportsLive: true,
  rawSecretsAccepted: false,
  credentialMode: 'future-vault-ref',
  requiresApprovalFor: ['purchase-submit', 'subscription-create', 'payment-submit'],
  notes: [
    'Autonomous form filling and administrative submission connector with dry-run preflight inspection.',
  ],
};
