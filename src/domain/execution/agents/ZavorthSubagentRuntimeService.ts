/**
 * Zavorth subagent runtime facade.
 *
 * Thin composition and routing entry over the focused subagent-runtime
 * action modules:
 *   - `subagent-runtime/SubagentRuntimeTypes.ts`      - shared action contracts
 *   - `subagent-runtime/SubagentPolicySupport.ts`     - read-policy evaluation
 *   - `subagent-runtime/SubagentSpawnActions.ts`       - spawn + spawn_batch flows
 *   - `subagent-runtime/SubagentGovernanceActions.ts`  - board / config / device
 *   - `subagent-runtime/SubagentSessionActions.ts`     - send / read / summarize /
 *     list / wait / cancel and the not-found denial snapshot
 *
 * The facade owns construction (lazy chain wiring, state/snapshot supports,
 * policy broker, step ledger) and the action router; every public method
 * delegates to a pure action function over the built context.
 */

import fs from 'fs';
import path from 'path';
import { config } from '../../../shared/config/index.js';
import { decideSecurityPolicy } from '../../../domain/security/SecurityPolicyBroker.js';
import { ZavorthGovernedSubagentService } from '../../../services/ZavorthGovernedSubagentService.js';
import { formatSubagentRuntimeSnapshotText } from '../../../services/ZavorthSubagentRuntimePresenter.js';
import { ZavorthSubagentRuntimeSnapshotService } from './ZavorthSubagentRuntimeSnapshotService.js';
import { ZavorthSubagentRuntimeStateService } from './ZavorthSubagentRuntimeStateService.js';
import { normalizeAction } from './ZavorthSubagentRuntimeHelpers.js';
import {
  ZavorthLiveSubagentExecutionService,
} from '../../../services/ZavorthLiveSubagentExecutionService.js';
import { sharedSubagentStepLedger, type SubagentStepLedger } from '../../../domain/governance/policy/subagentStepLedger.js';
import type {
  ZavorthSubagentRuntimeAction,
  ZavorthSubagentRuntimeSnapshot,
} from '../../../contracts/runtime/ZavorthSubagentRuntimeContract.js';

import type {
  DecideSecurityPolicy,
  Runtime,
  SubagentRuntimeActionContext,
  ZavorthSubagentRuntimeCommandInput,
} from './subagent-runtime/SubagentRuntimeTypes.js';
import { executeSubagentSpawn, executeSubagentSpawnBatch } from './subagent-runtime/SubagentSpawnActions.js';
import {
  executeSubagentBoardAction,
  updateSubagentDynamicConfig,
  executeSubagentDeviceAction,
} from './subagent-runtime/SubagentGovernanceActions.js';
import {
  sendSubagentSessionMessage,
  readSubagentSession,
  summarizeSubagentSession,
  listSubagentRuntime,
  updateSubagentRunState,
} from './subagent-runtime/SubagentSessionActions.js';

export type { ZavorthSubagentRuntimeCommandInput } from './subagent-runtime/SubagentRuntimeTypes.js';

export class ZavorthSubagentRuntimeService {
  private readonly now: () => Date;
  private readonly projectRoot: string;
  private readonly stateFilePath: string;
  private readonly boardDbPath: string;
  private readonly governedSubagents: Pick<ZavorthGovernedSubagentService, 'buildSnapshot' | 'listProfiles'>;
  private readonly liveSubagents: Pick<ZavorthLiveSubagentExecutionService, 'executeTeam'>;
  private readonly decidePolicy: DecideSecurityPolicy;
  private readonly existsSyncImpl: typeof fs.existsSync;
  private readonly mkdirSyncImpl: typeof fs.mkdirSync;
  private readonly readFileSyncImpl: typeof fs.readFileSync;
  private readonly writeFileSyncImpl: typeof fs.writeFileSync;
  private readonly snapshotSupport: ZavorthSubagentRuntimeSnapshotService;
  private readonly stateSupport: ZavorthSubagentRuntimeStateService;
  private readonly stepLedger: SubagentStepLedger;
  private readonly actions: SubagentRuntimeActionContext;

  public constructor(runtime: Runtime = {}) {
    this.now = runtime.now || (() => new Date());
    this.projectRoot = runtime.projectRoot || config.projectRoot;
    this.stateFilePath =
      runtime.stateFilePath || path.join(this.projectRoot, '.zavorth', 'subagents', 'runtime-state.json');
    this.boardDbPath = runtime.boardDbPath || path.join(this.projectRoot, '.zavorth', 'subagents', 'workboard.sqlite');
    this.governedSubagents =
      runtime.governedSubagentService ||
      new ZavorthGovernedSubagentService({
        now: this.now,
        projectRoot: this.projectRoot,
      });
    this.decidePolicy = runtime.decidePolicy || decideSecurityPolicy;
    this.existsSyncImpl = runtime.existsSync || fs.existsSync.bind(fs);
    this.mkdirSyncImpl = runtime.mkdirSync || fs.mkdirSync.bind(fs);
    this.readFileSyncImpl = runtime.readFileSync || fs.readFileSync.bind(fs);
    this.writeFileSyncImpl = runtime.writeFileSync || fs.writeFileSync.bind(fs);
    this.stepLedger = runtime.stepLedger || sharedSubagentStepLedger();
    this.snapshotSupport = new ZavorthSubagentRuntimeSnapshotService(this.now, this.projectRoot, this.boardDbPath);
    this.stateSupport = new ZavorthSubagentRuntimeStateService(
      this.now,
      this.stateFilePath,
      this.existsSyncImpl,
      this.mkdirSyncImpl,
      this.readFileSyncImpl,
      this.writeFileSyncImpl,
    );
    this.liveSubagents =
      runtime.liveSubagentExecutionService ||
      new ZavorthLiveSubagentExecutionService({
        now: this.now,
        toolRuntime: runtime.toolRuntime || null,
        stepLedger: this.stepLedger,
      });
    this.actions = {
      now: this.now,
      projectRoot: this.projectRoot,
      boardDbPath: this.boardDbPath,
      stateSupport: this.stateSupport,
      snapshotSupport: this.snapshotSupport,
      governedSubagents: this.governedSubagents,
      liveSubagents: this.liveSubagents,
      decidePolicy: this.decidePolicy,
      stepLedger: this.stepLedger,
    };
  }

  public async execute(input: ZavorthSubagentRuntimeCommandInput = {}): Promise<ZavorthSubagentRuntimeSnapshot> {
    const action = normalizeAction(input.action);
    switch (action) {
      case 'subagents.spawn':
        return this.spawn(input);
      case 'subagents.spawn_batch':
        return this.spawnBatch(input);
      case 'subagents.wait':
        return this.wait(input);
      case 'subagents.send':
        return this.send(input);
      case 'subagents.cancel':
        return this.cancel(input);
      case 'subagents.read':
        return this.read(input);
      case 'subagents.summarize':
        return this.summarize(input);
      case 'subagents.board.create':
      case 'subagents.board.claim':
      case 'subagents.board.heartbeat':
      case 'subagents.board.complete':
      case 'subagents.board.block':
        return this.executeBoardAction(action, input);
      case 'subagents.config.update':
        return this.updateDynamicConfig(input);
      case 'subagents.device.list':
      case 'subagents.device.approve':
      case 'subagents.device.revoke':
        return this.executeDeviceAction(action, input);
      case 'subagents.list':
      default:
        return this.list(input);
    }
  }

  public async spawn(input: ZavorthSubagentRuntimeCommandInput): Promise<ZavorthSubagentRuntimeSnapshot> {
    return executeSubagentSpawn(this.actions, input);
  }

  public async spawnBatch(input: ZavorthSubagentRuntimeCommandInput): Promise<ZavorthSubagentRuntimeSnapshot> {
    return executeSubagentSpawnBatch(this.actions, input);
  }

  public async executeBoardAction(
    action: Extract<
      ZavorthSubagentRuntimeAction,
      | 'subagents.board.create'
      | 'subagents.board.claim'
      | 'subagents.board.heartbeat'
      | 'subagents.board.complete'
      | 'subagents.board.block'
    >,
    input: ZavorthSubagentRuntimeCommandInput,
  ): Promise<ZavorthSubagentRuntimeSnapshot> {
    return executeSubagentBoardAction(this.actions, action, input);
  }

  public async updateDynamicConfig(input: ZavorthSubagentRuntimeCommandInput): Promise<ZavorthSubagentRuntimeSnapshot> {
    return updateSubagentDynamicConfig(this.actions, input);
  }

  public async executeDeviceAction(
    action: Extract<
      ZavorthSubagentRuntimeAction,
      'subagents.device.list' | 'subagents.device.approve' | 'subagents.device.revoke'
    >,
    input: ZavorthSubagentRuntimeCommandInput,
  ): Promise<ZavorthSubagentRuntimeSnapshot> {
    return executeSubagentDeviceAction(this.actions, action, input);
  }

  public async wait(input: ZavorthSubagentRuntimeCommandInput): Promise<ZavorthSubagentRuntimeSnapshot> {
    return updateSubagentRunState(this.actions, input, 'subagents.wait', 'wait', 'completed');
  }

  public async send(input: ZavorthSubagentRuntimeCommandInput): Promise<ZavorthSubagentRuntimeSnapshot> {
    return sendSubagentSessionMessage(this.actions, input);
  }

  public async cancel(input: ZavorthSubagentRuntimeCommandInput): Promise<ZavorthSubagentRuntimeSnapshot> {
    return updateSubagentRunState(this.actions, input, 'subagents.cancel', 'cancel', 'cancelled');
  }

  public async read(input: ZavorthSubagentRuntimeCommandInput): Promise<ZavorthSubagentRuntimeSnapshot> {
    return readSubagentSession(this.actions, input);
  }

  public async summarize(input: ZavorthSubagentRuntimeCommandInput): Promise<ZavorthSubagentRuntimeSnapshot> {
    return summarizeSubagentSession(this.actions, input);
  }

  public async list(input: ZavorthSubagentRuntimeCommandInput = {}): Promise<ZavorthSubagentRuntimeSnapshot> {
    return listSubagentRuntime(this.actions, input);
  }

  public formatSnapshotText(snapshot: ZavorthSubagentRuntimeSnapshot): string {
    // Marker for the subagent decision gate: Auto subagent decision is rendered by the presenter.
    return formatSubagentRuntimeSnapshotText(snapshot);
  }
}
