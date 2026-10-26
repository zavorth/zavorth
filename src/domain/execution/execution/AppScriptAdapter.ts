import { createHash, randomUUID } from 'node:crypto';
import type { RiskPolicyCategoryId } from '../../domain/security/RiskPolicyEngine.js';

export type AppScriptTargetKind = 'application' | 'website' | 'cli' | 'unknown';

export type AppScriptRequest = {
  adapterId: string;
  script: string;
  args?: string[];
  cwd?: string | null;
  target?: string | null;
  dryRun?: boolean;
  approved?: boolean;
  timeoutMs?: number;
  sourceSurface?: string | null;
  actorId?: string | null;
  riskCategory?: RiskPolicyCategoryId | null;
  approvalId?: string | null;
  authorizationDigest?: string | null;
};

export function digestAppScriptRequest(request: Pick<AppScriptRequest, 'adapterId' | 'script' | 'args' | 'cwd' | 'target' | 'riskCategory'>): string {
  return createHash('sha256').update(JSON.stringify({
    adapterId: request.adapterId,
    script: request.script,
    args: request.args || [],
    cwd: request.cwd || null,
    target: request.target || null,
    riskCategory: request.riskCategory || null,
  })).digest('hex');
}

export type AppScriptResult = {
  ok: boolean;
  status: 'preview' | 'executed' | 'approval_required' | 'blocked' | 'failed';
  adapterId: string;
  executionId: string;
  summary: string;
  stdout: string;
  stderr: string;
  receipt: {
    id: string;
    createdAt: string;
    target: string | null;
    sourceSurface: string | null;
    actorId: string | null;
    approved: boolean;
    liveExecution: boolean;
    authorizationDigest: string | null;
  };
};

export type AppScriptAdapter = {
  readonly id: string;
  readonly label: string;
  readonly targetKinds: readonly AppScriptTargetKind[];
  readonly languages: readonly string[];
  readonly liveExecutionAllowed: boolean;
  canHandle(request: AppScriptRequest): boolean;
  preview(request: AppScriptRequest): Promise<AppScriptResult> | AppScriptResult;
  execute(request: AppScriptRequest): Promise<AppScriptResult> | AppScriptResult;
};

export function createAppScriptExecutionId(): string {
  return `app-script-${Date.now()}-${randomUUID().slice(0, 8)}`;
}
