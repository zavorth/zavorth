import { useState, useCallback, useEffect } from 'react';
import { TelemetryAggregate } from '@domain/telemetry/TelemetryAggregate';
import { IGatewayTransportPort } from '../ports/IGatewayTransportPort';

export function useTelemetryStore(gateway: IGatewayTransportPort) {
  const [telemetry, setTelemetry] = useState<TelemetryAggregate>(() => TelemetryAggregate.initialize());

  const refresh = useCallback(async () => {
    const data = await gateway.fetchTelemetry();
    setTelemetry((prev) =>
      prev.withNodeStatus(data.localNode, data.remoteNodes).withUpdatedTokens(data.tokens),
    );
  }, [gateway]);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => {
      void refresh();
    }, 10_000);
    return () => clearInterval(interval);
  }, [refresh]);

  return {
    telemetry,
    localNode: telemetry.localEngineHealth,
    remoteNodes: telemetry.remoteNodes,
    tokens: telemetry.tokens,
    refresh,
  };
}
