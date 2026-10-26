import {
  buildZavorthTransactionConnectorContractSnapshot,
  ZAVORTH_TRANSACTION_CONNECTOR_CONTRACT_VERSION,
  type ZavorthTransactionTypedConnectorDefinition,
} from '../../src/contracts/transaction/ZavorthTransactionConnectorContract.js';

describe('ZavorthTransactionConnectorContract', () => {
  const connectors: ZavorthTransactionTypedConnectorDefinition[] = [
    {
      id: 'zavorth.connector.exchange.typed',
      kind: 'exchange',
      displayName: 'Exchange',
      trusted: true,
      enabled: true,
      supportedModes: ['dry-run', 'paper', 'live'],
      supportsLive: true,
      rawSecretsAccepted: false,
      credentialMode: 'future-vault-ref',
      requiresApprovalFor: ['trade-order'],
      notes: [],
    },
  ];

  it('publishes the Connector registry typed connector contract', () => {
    const snapshot = buildZavorthTransactionConnectorContractSnapshot(connectors);

    expect(snapshot.version).toBe(ZAVORTH_TRANSACTION_CONNECTOR_CONTRACT_VERSION);
    expect(snapshot.supportedModes).toEqual(['dry-run', 'sandbox', 'paper', 'live']);
    expect(snapshot.connectors[0]).toEqual(expect.objectContaining({
      id: 'zavorth.connector.exchange.typed',
      supportsLive: true,
      rawSecretsAccepted: false,
    }));
  });

  it('documents that live effects stay credential- and consent-gated', () => {
    const snapshot = buildZavorthTransactionConnectorContractSnapshot(connectors);

    expect(snapshot.invariants).toEqual(
      expect.arrayContaining([
        'Connector registry connectors can validate and simulate payloads, but cannot execute live effects without credentials.',
        'All connector run results report externalSideEffects=false.',
        'Real-money dry-runs require a Approval gate approval-granted ledger entry.',
        'Connector payloads accept vault credential references only, never raw secrets.',
        'supportsLive is activated dynamically when required provider credentials and mandates are present.',
      ]),
    );
  });
});
