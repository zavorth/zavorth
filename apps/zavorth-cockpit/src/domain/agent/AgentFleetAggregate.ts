import type { AgentProfile, AgentOperationalStatus } from './AgentProfile';

export interface AgentFleetState {
  readonly fleetId: string;
  readonly agents: readonly AgentProfile[];
  readonly selectedAgentId?: string;
}

export class AgentFleetAggregate {
  private _state: AgentFleetState;

  constructor(initialState?: Partial<AgentFleetState>) {
    this._state = {
      fleetId: initialState?.fleetId ?? 'flt_sovereign_swarm',
      agents: initialState?.agents ?? [
        {
          agentId: 'agt_architect_1',
          name: 'Zavorth Chief Architect',
          role: 'chief_architect',
          status: 'executing',
          assignedModelId: 'gemini-2.5-pro',
          currentTaskId: 'tsk_2',
          uptimeSeconds: 14200,
          capabilities: {
            canExecuteShell: true,
            canMutateFilesystem: true,
            canAccessNetwork: true,
            canSpawnSubagents: true,
          },
          systemPromptSummary: 'Maintains architectural integrity, hexagonal boundaries, and ubiquitous DDD language.',
        },
        {
          agentId: 'agt_systems_2',
          name: 'Zavorth Systems Engineer',
          role: 'systems_engineer',
          status: 'idle',
          assignedModelId: 'claude-3-7-sonnet',
          uptimeSeconds: 11800,
          capabilities: {
            canExecuteShell: true,
            canMutateFilesystem: true,
            canAccessNetwork: true,
            canSpawnSubagents: false,
          },
          systemPromptSummary: 'Constructs robust adapters, WebSocket streams, and IPC bridges with zero mocks.',
        },
        {
          agentId: 'agt_custodian_3',
          name: 'Epistemic Memory Custodian',
          role: 'memory_custodian',
          status: 'idle',
          assignedModelId: 'gemini-2.5-flash',
          uptimeSeconds: 9400,
          capabilities: {
            canExecuteShell: false,
            canMutateFilesystem: false,
            canAccessNetwork: false,
            canSpawnSubagents: false,
          },
          systemPromptSummary: 'Manages semantic vector corpora, anchors indexing, and retrieval confidence.',
        },
      ],
      selectedAgentId: initialState?.selectedAgentId,
    };
  }

  public get state(): AgentFleetState {
    return this._state;
  }

  public get agents(): readonly AgentProfile[] {
    return this._state.agents;
  }

  public selectAgent(agentId: string | undefined): void {
    this._state = {
      ...this._state,
      selectedAgentId: agentId,
    };
  }

  public updateAgentStatus(agentId: string, status: AgentOperationalStatus, taskId?: string): void {
    const agents = this._state.agents.map((a) => {
      if (a.agentId === agentId) {
        return {
          ...a,
          status,
          currentTaskId: taskId ?? a.currentTaskId,
        };
      }
      return a;
    });

    this._state = {
      ...this._state,
      agents,
    };
  }
}
