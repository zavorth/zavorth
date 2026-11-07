import type { PersonaService } from './PersonaService.js';
import type { AgentPeerDescriptor } from '../../domain/ecosystem/application/contracts/AgentSwarmMeshContract.js';

export const SWARM_PERSONA_ROLE_ID = 'swarm-bot' as const;

export interface SwarmPersonaInvokeResult {
  readonly worker: AgentPeerDescriptor;
  readonly output: string;
  readonly conversationId: string | null;
}

export interface SwarmPersonaAdapterOptions {
  readonly personas: PersonaService;
}

export class SwarmPersonaAdapter {
  private readonly personas: PersonaService;

  public constructor(options: SwarmPersonaAdapterOptions) {
    this.personas = options.personas;
  }

  public async describeWorker(personaId: string): Promise<AgentPeerDescriptor> {
    const persona = await this.personas.describe(personaId);
    return {
      agentId: persona.id,
      name: persona.displayName,
      endpoint: `persona:${persona.id}`,
      capabilities: persona.allowedTools ? [...persona.allowedTools] : [],
      pricePerTaskSatoshis: 0,
      maxConcurrency: 1,
      reputationScore: 100,
      status: 'available',
    };
  }

  public async invokeWorker(personaId: string, prompt: string, conversationId?: string | null): Promise<SwarmPersonaInvokeResult> {
    const worker = await this.describeWorker(personaId);
    const text = prompt.trim();
    if (!text) throw new Error('Swarm worker prompt is required.');
    const result = await this.personas.invokePersona(personaId, text, conversationId ?? null);
    return { worker, output: result.output, conversationId: result.conversationId };
  }
}
