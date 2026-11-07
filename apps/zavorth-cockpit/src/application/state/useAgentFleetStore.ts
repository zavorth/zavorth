import { useState, useCallback } from 'react';
import { AgentFleetAggregate } from '../../domain/agent/AgentFleetAggregate';

export function useAgentFleetStore() {
  const [aggregate] = useState(() => new AgentFleetAggregate());
  const [revision, setRevision] = useState(0);

  const trigger = useCallback(() => setRevision((r) => r + 1), []);

  const selectAgent = useCallback(
    (id: string | undefined) => {
      aggregate.selectAgent(id);
      trigger();
    },
    [aggregate, trigger],
  );

  return {
    revision,
    aggregate,
    state: aggregate.state,
    agents: aggregate.agents,
    selectedAgentId: aggregate.state.selectedAgentId,
    selectAgent,
  };
}

export type AgentFleetStore = ReturnType<typeof useAgentFleetStore>;
