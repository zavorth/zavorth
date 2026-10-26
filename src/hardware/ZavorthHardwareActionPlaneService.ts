/**
 * Zavorth hardware action plane facade.
 *
 * Thin composition entry over the focused hardware-action-plane modules:
 *   - `hardware-action-plane/HardwareActionPlaneTypes.ts`     - public contracts + context
 *   - `hardware-action-plane/HardwareNormalizationSupport.ts` - pure normalization/policy helpers
 *   - `hardware-action-plane/HardwareStateStore.ts`           - durable state, audit, policy ledger
 *   - `hardware-action-plane/HardwarePlaneProjection.ts`       - provider/device views + snapshot
 *   - `hardware-action-plane/HardwareSafetyControls.ts`       - emergency stop + failure guards
 *   - `hardware-action-plane/HardwarePlanExecution.ts`       - register/plan/approve/apply flows
 *
 * The facade owns construction (workspace, state file, mutation plane,
 * trust decision, policy ledger, provider adapters, fs seams) and builds one
 * action context; every public method delegates to a pure module function.
 * The public type surface is pinned with explicit re-exports.
 */

import fs from 'fs';
import path from 'path';
import { config } from '../shared/config/index.js';
import { ZavorthMutationPlaneService } from '../domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import { TrustDecisionService } from '@zavorth/domain/domain/security/application/services/TrustDecisionService.js';
import { TrustPlanePolicyLedgerService } from '@zavorth/domain/governance/infrastructure/policy/TrustPlanePolicyLedgerService.js';
import type {
  HardwareActionContext,
  HardwareRuntime,
} from './hardware-action-plane/HardwareActionPlaneTypes.js';
import { buildHardwareSnapshot } from './hardware-action-plane/HardwarePlaneProjection.js';
import {
  registerHardwareDevice,
  planHardwareAction,
  approveHardwarePlan,
  applyHardwarePlan,
} from './hardware-action-plane/HardwarePlanExecution.js';
import {
  activateHardwareEmergencyStop,
  clearHardwareEmergencyStop,
  recordHardwareAutomationFailure,
} from './hardware-action-plane/HardwareSafetyControls.js';

export type {
  HardwareProviderId,
  HardwareProviderStatus,
  HardwareDeviceType,
  HardwareDeviceVisibility,
  HardwareActionStatus,
  HardwareApplyStatus,
  HardwareProviderView,
  HardwareDeviceRecord,
  HardwareDeviceView,
  HardwareAuditEntry,
  HardwareEmergencyStop,
  HardwareAutomationFailureGuard,
  HardwareActionPlaneState,
  HardwareActionPlaneSnapshot,
  HardwareProviderActionEvidence,
  HardwareProviderAdapter,
  HardwarePlanActionInput,
  HardwarePlanActionResult,
  HardwareApplyPlanResult,
} from './hardware-action-plane/HardwareActionPlaneTypes.js';

export class ZavorthHardwareActionPlaneService {
  private readonly ctx: HardwareActionContext;

  constructor(runtime: HardwareRuntime = {}) {
    const now = runtime.now || (() => new Date());
    const workspaceRoot = String(runtime.workspaceRoot || config.projectRoot || process.cwd()).trim();
    const stateFile = String(
      runtime.stateFile
      || path.join(workspaceRoot, 'data', 'runtime', 'hardware-action-plane', 'hardware.json'),
    );
    this.ctx = {
      now,
      workspaceRoot,
      stateFile,
      env: runtime.env || process.env,
      mutationPlane: runtime.mutationPlaneService || new ZavorthMutationPlaneService(),
      trustDecision: runtime.trustDecisionService || new TrustDecisionService(),
      policyLedger: runtime.policyLedgerService || new TrustPlanePolicyLedgerService(),
      providerAdapters: runtime.providerAdapters || {},
      existsSync: runtime.existsSync || fs.existsSync.bind(fs),
      readFileSync: runtime.readFileSync || fs.readFileSync.bind(fs),
      writeFileSync: runtime.writeFileSync || fs.writeFileSync.bind(fs),
      mkdirSync: runtime.mkdirSync || fs.mkdirSync.bind(fs),
    };
  }

  public async buildSnapshot(input: { includeHidden?: boolean; limit?: number } = {}) {
    return buildHardwareSnapshot(this.ctx, input);
  }

  public registerDevice(input: Parameters<typeof registerHardwareDevice>[1]) {
    return registerHardwareDevice(this.ctx, input);
  }

  public async planAction(input: Parameters<typeof planHardwareAction>[1]) {
    return planHardwareAction(this.ctx, input);
  }

  public async approvePlan(input: Parameters<typeof approveHardwarePlan>[1]) {
    return approveHardwarePlan(this.ctx, input);
  }

  public async applyPlan(input: Parameters<typeof applyHardwarePlan>[1]) {
    return applyHardwarePlan(this.ctx, input);
  }

  public activateEmergencyStop(input: Parameters<typeof activateHardwareEmergencyStop>[1] = {}) {
    return activateHardwareEmergencyStop(this.ctx, input);
  }

  public clearEmergencyStop(input: Parameters<typeof clearHardwareEmergencyStop>[1] = {}) {
    return clearHardwareEmergencyStop(this.ctx, input);
  }

  public recordAutomationFailure(input: Parameters<typeof recordHardwareAutomationFailure>[1]) {
    return recordHardwareAutomationFailure(this.ctx, input);
  }
}
