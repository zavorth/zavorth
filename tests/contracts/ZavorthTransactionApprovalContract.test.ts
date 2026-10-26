import {
  buildZavorthTransactionApprovalContractSnapshot,
  ZAVORTH_TRANSACTION_APPROVAL_CONTRACT_VERSION,
} from '../../src/contracts/transaction/ZavorthTransactionApprovalContract.js';

describe('ZavorthTransactionApprovalContract', () => {
  it('publishes the Approval gate approval ledger contract', () => {
    const snapshot = buildZavorthTransactionApprovalContractSnapshot();

    expect(snapshot.version).toBe(ZAVORTH_TRANSACTION_APPROVAL_CONTRACT_VERSION);
    expect(snapshot.ledgerEntryKinds).toEqual([
      'preview-recorded',
      'approval-granted',
      'approval-rejected',
      'approval-blocked',
      'execution-settled',
    ]);
    expect(snapshot.decisions).toEqual(['approved', 'rejected']);
  });

  it('documents that approval is still not live execution', () => {
    const snapshot = buildZavorthTransactionApprovalContractSnapshot();

    expect(snapshot.invariants).toEqual(
      expect.arrayContaining([
        'Approving a preview in Approval gate does not execute a transaction.',
        'Approved previews still report liveExecutionAuthorized=false until a later connector execution phase.',
        'Execution-settled entries are signed durable receipts produced only by the atomic just-in-time settle operation.',
        'Raw secrets must never appear in approval ledger entries.',
      ]),
    );
  });
});
