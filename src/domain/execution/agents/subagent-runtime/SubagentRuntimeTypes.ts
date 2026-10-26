/**
 * Subagent runtime action contracts.
 *
 * Shared types for the decomposed subagent runtime: the runtime dependency
 * bag accepted by the service constructor, the public command input, the
 * security policy callback signature and the action context handed to the
 * focused action modules.
 */

import type { ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  type ZavorthSubagentRuntimeAction,
  type ZavorthSubagentRuntimeExecutionMode,
  type ZavorthSubagentRuntimeMode,
  type ZavorthSubagentRoleMode,
  type ZavorthSubagentSandboxBackendId,
  type ZavorthSubagentDynamicConfigSettings,
} from '../../../../contracts/runtime/ZavorthSubagentRuntimeContract.js';
import type { ZavorthSubagentAutoInvocationTelemetry } from '../../../../contracts/runtime/ZavorthSubagentAutoInvocationContract.js';
import type {
  SecurityPolicyBrokerDecision,
  SecurityPolicyBrokerRequest,
} from '../../../../domain/security/SecurityPolicyBroker.js';
import type { ZavorthGovernedSubagentService } from '../../../../services/ZavorthGovernedSubagentService.js';
import type { ZavorthLiveSubagentExecutionService } from '../../../../services/ZavorthLiveSubagentExecutionService.js';
import type { SubagentStepLedger } from '../../../../domain/governance/policy/subagentStepLedger.js';
import type { SecurityProfileId } from '../../../../domain/security/SecurityProfile.js';
import type { ZavorthSubagentRuntimeStateService } from '../ZavorthSubagentRuntimeStateService.js';
import type { ZavorthSubagentRuntimeSnapshotService } from '../ZavorthSubagentRuntimeSnapshotService.js';
import type { RuntimeRisk } from '../ZavorthSubagentRuntimeHelpers.js';
import fs from 'fs';

export type DecideSecurityPolicy = (
  request: SecurityPolicyBrokerRequest,
  runtime?: { now?: () => Date },
) => SecurityPolicyBrokerDecision;

export type Runtime = {
  now?: () => Date;
  projectRoot?: string;
  stateFilePath?: string;
  boardDbPath?: string;
  governedSubagentService?: Pick<ZavorthGovernedSubagentService, 'buildSnapshot' | 'listProfiles'>;
  liveSubagentExecutionService?: Pick<ZavorthLiveSubagentExecutionService, 'executeTeam'>;
  toolRuntime?: {
    getToolDefinitions(): ToolDefinition[];
    executeTool(toolName: string, args: unknown): Promise<string>;
  } | null;
  stepLedger?: SubagentStepLedger | null;
  decidePolicy?: DecideSecurityPolicy;
  existsSync?: typeof fs.existsSync;
  mkdirSync?: typeof fs.mkdirSync;
  readFileSync?: typeof fs.readFileSync;
  writeFileSync?: typeof fs.writeFileSync;
};

export type ZavorthSubagentRuntimeCommandInput = {
  action?: ZavorthSubagentRuntimeAction | string | null;
  task?: string | null;
  message?: string | null;
  sessionId?: string | null;
  runId?: string | null;
  parentRunId?: string | null;
  mode?: ZavorthSubagentRuntimeMode | string | null;
  roleIds?: string[] | null;
  channel?: string | null;
  actorId?: string | null;
  threadId?: string | null;
  approvalId?: string | null;
  explicitSubagents?: boolean | null;
  live?: boolean | null;
  dryLive?: boolean | null;
  executionMode?: ZavorthSubagentRuntimeExecutionMode | string | null;
  sourceSurface?: 'task' | 'channel' | 'cron' | 'skill' | 'plugin' | 'internal' | string | null;
  providerName?: string | null;
  modelName?: string | null;
  /** Worker identities declared by the caller; one worker per role when provided. */
  dynamicRoles?: Array<{ id: string; label: string; objective: string; profileId?: string | null }> | null;
  /** Per-worker model overrides keyed by worker id; a worker without an entry uses the run-level model. */
  workerModels?: Array<{ profileId: string; providerName?: string | null; modelName?: string | null }> | null;
  maxLiveWorkers?: number | null;
  maxToolCalls?: number | null;
  maxConcurrentChildren?: number | null;
  childTimeoutMs?: number | null;
  autoInvocation?: ZavorthSubagentAutoInvocationTelemetry | null;
  securityProfile?: SecurityProfileId | string | null;
  maxSpawnDepth?: number | null;
  maxChildren?: number | null;
  tasks?: string[] | null;
  roleMode?: ZavorthSubagentRoleMode | string | null;
  workerId?: string | null;
  taskId?: string | null;
  configPatch?: Partial<ZavorthSubagentDynamicConfigSettings> | null;
  sandboxBackend?: ZavorthSubagentSandboxBackendId | string | null;
  cloudSandboxEnabled?: boolean | null;
  inheritToolsets?: boolean | null;
  deviceId?: string | null;
  deviceLabel?: string | null;
  deviceCapabilities?: string[] | null;
  persistState?: boolean | null;
  /** Structured risk signals — free-text task never keyword-routes risk. */
  riskHints?: Partial<RuntimeRisk> | null;
};

/**
 * The dependency slice the extracted action modules operate on. The facade
 * service builds it once in its constructor; the action functions are pure
 * with respect to it (no service-wide singleton state).
 */
export type SubagentRuntimeActionContext = {
  readonly now: () => Date;
  readonly projectRoot: string;
  readonly boardDbPath: string;
  readonly stateSupport: ZavorthSubagentRuntimeStateService;
  readonly snapshotSupport: ZavorthSubagentRuntimeSnapshotService;
  readonly governedSubagents: Pick<ZavorthGovernedSubagentService, 'buildSnapshot' | 'listProfiles'>;
  readonly liveSubagents: Pick<ZavorthLiveSubagentExecutionService, 'executeTeam'>;
  readonly decidePolicy: DecideSecurityPolicy;
  readonly stepLedger: SubagentStepLedger;
};
