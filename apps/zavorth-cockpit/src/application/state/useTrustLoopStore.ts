import { useState, useCallback, useMemo } from 'react';
import { TrustLoopAggregate } from '../../domain/governance/TrustLoopAggregate';
import type { AgentRuntimeEventBusPort } from '../ports/AgentRuntimeEventBusPort';
import { ApproveActionUseCase } from '../use-cases/ApproveActionUseCase';

export function useTrustLoopStore(eventBus: AgentRuntimeEventBusPort) {
  const [aggregate] = useState(() => new TrustLoopAggregate());
  const [revision, setRevision] = useState(0);

  const trigger = useCallback(() => setRevision((r) => r + 1), []);

  const pendingRequests = useMemo(() => aggregate.pendingRequests, [aggregate, revision]);

  const selectRequest = useCallback(
    (id: string | undefined) => {
      aggregate.selectRequest(id);
      trigger();
    },
    [aggregate, trigger],
  );

  const decide = useCallback(
    async (requestId: string, approved: boolean, comment?: string) => {
      const useCase = new ApproveActionUseCase(eventBus);
      await useCase.execute(aggregate, requestId, approved, comment);
      trigger();
    },
    [aggregate, eventBus, trigger],
  );

  return {
    revision,
    aggregate,
    state: aggregate.state,
    pendingRequests,
    selectedRequestId: aggregate.state.selectedRequestId,
    selectRequest,
    decide,
  };
}

export type TrustLoopStore = ReturnType<typeof useTrustLoopStore>;
