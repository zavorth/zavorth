import { PersonaService } from '../../application/personas/PersonaService.js';
import { PersonaPipelineService } from '../../application/personas/PersonaPipelineService.js';
import { ForgeService } from '../../application/personas/ForgeService.js';
import { DynamicPersonaCompilerService, type PersonaSynthesisLlmClient } from '../../domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import type { PersonaTaskRunner } from '../../domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import type { PersonaInvoker } from '../../domain/personas/PersonaInvoker.js';
import { PersonaDiskStore, type PersonaDiskStoreOptions } from './PersonaDiskStore.js';
import { CircleDiskStore, type CircleDiskStoreOptions } from './CircleDiskStore.js';
import { PersonaInvokerAdapter } from './PersonaInvokerAdapter.js';

export interface CreatePersonasRuntimeInput {
  readonly personasDir?: string;
  readonly circlesDir?: string;
  readonly legacyBotsDir?: string;
  readonly taskRunner?: PersonaTaskRunner | null;
  readonly llmClient?: PersonaSynthesisLlmClient | null;
  readonly defaultPersonaId: string;
}

export interface PersonasRuntime {
  readonly personas: PersonaService;
  readonly invoker: PersonaInvoker | null;
  readonly pipeline: PersonaPipelineService | null;
  readonly forge: ForgeService;
  readonly personaStore: PersonaDiskStore;
  readonly circleStore: CircleDiskStore;
}

export function createPersonasRuntime(input: CreatePersonasRuntimeInput): PersonasRuntime {
  const personaStore = new PersonaDiskStore({
    personasDir: input.personasDir,
    legacyBotsDir: input.legacyBotsDir,
  });
  const circleStore = new CircleDiskStore({ circlesDir: input.circlesDir });
  const invoker = input.taskRunner ? new PersonaInvokerAdapter({ personas: personaStore, runner: input.taskRunner }) : null;
  const personas = new PersonaService({ personas: personaStore, circles: circleStore, invoker, defaultPersonaId: input.defaultPersonaId });
  const pipeline = invoker ? new PersonaPipelineService({ personas, invoker }) : null;
  const forge = new ForgeService({ personas, compiler: new DynamicPersonaCompilerService(input.llmClient ?? null) });
  return { personas, invoker, pipeline, forge, personaStore, circleStore };
}

export type { PersonaDiskStoreOptions, CircleDiskStoreOptions };
