import { useState, useEffect } from 'react';
import { TelemetryAggregate } from '../../domain/telemetry/TelemetryAggregate';
import type { AgentRuntimeEventBusPort } from '../ports/AgentRuntimeEventBusPort';

export function useCockpitTelemetryStore(eventBus: AgentRuntimeEventBusPort) {
  const [aggregate] = useState(() => new TelemetryAggregate());
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const unsubscribe = eventBus.subscribe((event) => {
      switch (event.type) {
        case 'turn_complete': {
          aggregate.recordTokenUsage(event.promptTokens, event.completionTokens, event.cachedTokens);
          setRevision((r) => r + 1);
          break;
        }
        case 'telemetry_heartbeat': {
          aggregate.updateConnectivity('connected', event.latencyMs);
          setRevision((r) => r + 1);
          break;
        }
      }
    });

    return unsubscribe;
  }, [eventBus, aggregate]);

  return {
    revision,
    aggregate,
    tokenAccounting: aggregate.tokenAccounting,
    nodeHealth: aggregate.nodeHealth,
  };
}

export type CockpitTelemetryStore = ReturnType<typeof useCockpitTelemetryStore>;
