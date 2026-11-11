import type { InstantMs } from '../../contracts';
import type {
  ApprovalMode,
  AutonomyLevel,
  RiskBudgetMode,
} from '../approval/approval-types';

/** Where an agent runs, and how isolated it is from the host. */
export type AgentIsolationMode = 'direct' | 'temp-worktree' | 'docker' | 'wsl' | 'external-sandbox';

/** A scheduled routine attached to a persona. */
export interface PersonaRoutine {
  readonly id: string;
  readonly name: string;
  readonly cronExpression: string;
  readonly taskPrompt: string;
  readonly targetChannel?: string | undefined;
  readonly enabled: boolean;
  readonly lastRunAt?: InstantMs | undefined;
}

/** The approval posture a persona runs under. */
export interface PersonaPosture {
  readonly autonomyLevel: AutonomyLevel;
  readonly riskBudgetMode: RiskBudgetMode;
  readonly approvalMode: ApprovalMode;
}

/** A persona: the identity, the permissions and the habits of an agent. */
export interface AgentPersona {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly avatar: string;
  readonly systemPrompt: string;
  readonly modelPreference?: string | undefined;
  readonly allowedTools?: readonly string[] | undefined;
  readonly allowedDomains?: readonly string[] | undefined;
  readonly isolationMode: AgentIsolationMode;
  readonly passiveInspectionEnabled: boolean;
  readonly routines?: readonly PersonaRoutine[] | undefined;
  readonly posture?: PersonaPosture | undefined;
  readonly createdAt: InstantMs;
  readonly updatedAt: InstantMs;
}

/** The persona fields a caller supplies; every other field has a default. */
export interface PersonaInput {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly systemPrompt: string;
  readonly createdAt: InstantMs;
  readonly updatedAt: InstantMs;
  readonly avatar?: string | undefined;
  readonly modelPreference?: string | undefined;
  readonly allowedTools?: readonly string[] | undefined;
  readonly allowedDomains?: readonly string[] | undefined;
  readonly isolationMode?: AgentIsolationMode | undefined;
  readonly passiveInspectionEnabled?: boolean | undefined;
  readonly routines?: readonly PersonaRoutine[] | undefined;
  readonly posture?: PersonaPosture | undefined;
}

/**
 * Builds a persona, filling every unspecified field with its default.
 *
 * The defaults keep the persona observable: it runs directly, it inspects
 * passively and it approves everything it does not explicitly need to do.
 *
 * @param input - The persona fields supplied by the caller.
 * @returns A complete persona.
 */
export function createPersona(input: PersonaInput): AgentPersona {
  return {
    id: input.id,
    name: input.name,
    role: input.role,
    avatar: input.avatar ?? '',
    systemPrompt: input.systemPrompt,
    modelPreference: input.modelPreference,
    allowedTools: input.allowedTools,
    allowedDomains: input.allowedDomains,
    isolationMode: input.isolationMode ?? 'direct',
    passiveInspectionEnabled: input.passiveInspectionEnabled ?? true,
    routines: input.routines,
    posture: input.posture,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };
}
