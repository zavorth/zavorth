import { useState, useCallback, useEffect } from 'react';
import { TrustLoopAggregate } from '@domain/governance/TrustLoopAggregate';
import { ApprovalRequest } from '@domain/governance/ApprovalRequest';
import { DecideApprovalUseCase } from '../use-cases/DecideApprovalUseCase';
import { IGatewayTransportPort } from '../ports/IGatewayTransportPort';

export function useGovernanceStore(gateway: IGatewayTransportPort) {
  const [trustLoop, setTrustLoop] = useState<TrustLoopAggregate>(() => TrustLoopAggregate.initialize());
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);

  const refreshApprovals = useCallback(async () => {
    const list = await gateway.fetchPendingApprovals();
    setTrustLoop((current) => {
      let loop = current;
      for (const req of list) {
        if (!loop.pendingApprovals.some((p) => p.requestId === req.requestId)) {
          loop = loop.enqueueApproval(req);
        }
      }
      return loop;
    });
  }, [gateway]);

  useEffect(() => {
    void refreshApprovals();
  }, [refreshApprovals]);

  const decide = useCallback(
    async (requestId: string, decision: 'granted' | 'denied', reason?: string) => {
      const useCase = new DecideApprovalUseCase(gateway);
      const nextLoop = await useCase.execute(trustLoop, requestId, decision, reason);
      setTrustLoop(nextLoop);
      if (selectedRequestId === requestId) {
        setSelectedRequestId(null);
      }
    },
    [trustLoop, gateway, selectedRequestId],
  );

  const selectedRequest = trustLoop.pendingApprovals.find((r) => r.requestId === selectedRequestId);

  const addSimulatedApproval = useCallback((request: ApprovalRequest) => {
    setTrustLoop((prev) => prev.enqueueApproval(request));
  }, []);

  return {
    trustLoop,
    pendingApprovals: trustLoop.pendingApprovals,
    resolvedApprovals: trustLoop.resolvedApprovals,
    score: trustLoop.score,
    selectedRequest,
    setSelectedRequestId,
    decide,
    refreshApprovals,
    addSimulatedApproval,
  };
}
