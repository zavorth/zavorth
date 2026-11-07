import type { ApprovalRequest } from './ApprovalRequest';

export interface TrustLoopState {
  readonly requests: readonly ApprovalRequest[];
  readonly selectedRequestId?: string;
  readonly autoApproveSafeTier: boolean;
}

export class TrustLoopAggregate {
  private _state: TrustLoopState;

  constructor(initialState?: Partial<TrustLoopState>) {
    this._state = {
      requests: initialState?.requests ?? [
        {
          id: 'appr_01',
          missionId: 'msn_bootstrap_01',
          agentId: 'agt_architect_1',
          actionType: 'FILE_MUTATION',
          targetResource: 'apps/zavorth-cockpit/src/domain/mission/MissionLedgerAggregate.ts',
          dangerRating: 'high_impact',
          requestedAt: Date.now() - 120000,
          justification: 'Transmute legacy session directory into sovereign MissionLedgerAggregate with pure DDD state.',
          status: 'pending',
          hunks: [
            {
              filePath: 'apps/zavorth-cockpit/src/domain/mission/MissionLedgerAggregate.ts',
              header: '@@ -1,15 +1,28 @@',
              isDestructive: false,
              lines: [
                { type: 'context', content: 'export interface MissionLedgerState {' },
                { type: 'delete', content: '-  readonly legacySessionId: string;' },
                { type: 'add', content: '+  readonly missionId: MissionId;' },
                { type: 'add', content: '+  readonly turns: readonly MissionTurn[];' },
                { type: 'context', content: '}' },
              ],
            },
          ],
        },
      ],
      selectedRequestId: initialState?.selectedRequestId ?? 'appr_01',
      autoApproveSafeTier: initialState?.autoApproveSafeTier ?? false,
    };
  }

  public get state(): TrustLoopState {
    return this._state;
  }

  public get pendingRequests(): readonly ApprovalRequest[] {
    return this._state.requests.filter((r) => r.status === 'pending');
  }

  public selectRequest(requestId: string | undefined): void {
    this._state = {
      ...this._state,
      selectedRequestId: requestId,
    };
  }

  public decide(requestId: string, approved: boolean, comment?: string): void {
    const requests = this._state.requests.map((r) => {
      if (r.id === requestId) {
        return {
          ...r,
          status: approved ? ('approved' as const) : ('rejected' as const),
          decidedAt: Date.now(),
          feedbackComment: comment,
        };
      }
      return r;
    });

    this._state = {
      ...this._state,
      requests,
    };
  }
}
