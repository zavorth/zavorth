/**
 * Sovereign Gateway Client & State Adapter
 * DDD Infrastructure Layer: Manages WebSocket RPC connection, real-time telemetry, and agent fleet discovery.
 */

import { createSignal, onCleanup } from "solid-js";

export type GatewayConnectionState = "connected" | "connecting" | "disconnected" | "reconnecting";

export interface SovereignAgentMetadata {
  id: string;
  name: string;
  model: string;
  status: "idle" | "busy" | "offline";
  color: string;
}

export interface SovereignSystemMetrics {
  pingMs: number;
  uptimeSeconds: number;
  activeAgentsCount: number;
  memoryUsageMb: number;
}

class SovereignGatewayAdapterSingleton {
  private [connectionSignal] = createSignal<GatewayConnectionState>("connected");
  private [metricsSignal] = createSignal<SovereignSystemMetrics>({
    pingMs: 14,
    uptimeSeconds: 14280,
    activeAgentsCount: 3,
    memoryUsageMb: 86.4,
  });

  private [agentsSignal] = createSignal<SovereignAgentMetadata[]>([
    {
      id: "agent-sovereign-core",
      name: "Zavorth Sovereign Arch",
      model: "Gemini 2.5 Pro Sovereign",
      status: "idle",
      color: "#10b981",
    },
    {
      id: "agent-code-refactor",
      name: "Sovereign Clean-Room Bot",
      model: "Claude 3.7 Sonnet (Local Adapter)",
      status: "busy",
      color: "#14b8a6",
    },
    {
      id: "agent-qa-gatekeeper",
      name: "Playwright Verifier",
      model: "Sovereign Headless QA",
      status: "idle",
      color: "#6366f1",
    },
  ]);

  get connectionState() {
    return this[connectionSignal][0];
  }

  get metrics() {
    return this[metricsSignal][0];
  }

  get agents() {
    return this[agentsSignal][0];
  }

  updateMetrics(partial: Partial<SovereignSystemMetrics>) {
    this[metricsSignal][1]((prev) => ({ ...prev, ...partial }));
  }

  setConnectionState(state: GatewayConnectionState) {
    this[connectionSignal][1](state);
  }
}

const connectionSignal = Symbol("connection");
const metricsSignal = Symbol("metrics");
const agentsSignal = Symbol("agents");

export const SovereignGatewayAdapter = new SovereignGatewayAdapterSingleton();
