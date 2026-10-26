
import path from 'path';
import { BaseTool } from '../BaseTool.js';
import { WorkspaceResolver } from '../../../../domain/security/WorkspaceResolver.js';
import { WorkspaceCommandRiskClassifier } from '../../../security/application/WorkspaceCommandRiskClassifier.js';
import { WorkspaceCommandApprovalService } from '../../../../domain/governance/infrastructure/approvals/WorkspaceCommandApprovalService.js';
import { WorkspaceCommandRunnerService } from '../../../workspace/application/WorkspaceCommandRunnerService.js';
import { TrustedWorkspaceService } from '../../../security/application/TrustedWorkspaceService.js';
import { WorkspaceTaskMandateService } from '../../../execution/application/WorkspaceTaskMandateService.js';
import { WorkspaceCommandSessionGate } from './WorkspaceCommandSessionGate.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export class WorkspaceCommandRunTool extends BaseTool {
  public readonly name = 'workspace.command.run';
  public readonly description = 'Runs a command that was previously proposed and approved.';

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      command: {
        type: 'string',
        description: 'Complete command to execute, exactly as proposed.',
      },
      operationId: {
        type: 'string',
        description: 'Approval identifier returned by workspace.command.propose.',
      },
      cwd: {
        type: 'string',
        description: 'Execution directory, relative or absolute inside the workspace. Default: "."',
      },
      timeoutMs: {
        type: 'number',
        description: 'Command execution timeout in milliseconds. Max: 60000. Default: 30000.',
      },
    },
    required: ['command', 'operationId'],
  };

  private readonly classifier: WorkspaceCommandRiskClassifier;
  private readonly approvalService: WorkspaceCommandApprovalService;
  private readonly runnerService: WorkspaceCommandRunnerService;
  private readonly sessionGate: WorkspaceCommandSessionGate | undefined;

  constructor(
    classifier = new WorkspaceCommandRiskClassifier(),
    approvalService = new WorkspaceCommandApprovalService(),
    runnerService = new WorkspaceCommandRunnerService(),
    sessionGate?: WorkspaceCommandSessionGate,
  ) {
    super();
    this.classifier = classifier;
    this.approvalService = approvalService;
    this.runnerService = runnerService;
    this.sessionGate = sessionGate;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const command = args.command as string;
    const operationId = args.operationId as string;
    let cwdInput = (args.cwd as string) || '.';
    const sessionId = typeof args.sessionId === 'string' && args.sessionId.trim().length > 0
      ? args.sessionId.trim()
      : undefined;
    let timeoutMs = Number(args.timeoutMs || 30000);

    if (timeoutMs > 60000) timeoutMs = 60000;
    if (timeoutMs < 1000) timeoutMs = 1000;

    if (!command || !operationId) {
      return JSON.stringify({ success: false, error: '"command" and "operationId" are required parameters.' });
    }

    try {
      let workspaceRoot: string;
      let workspaceId: string;
      let hitl: { decision: string; denialCount?: number; circuitBreakerTripped?: boolean } | null = null;
      let sessionGateHandled = false;

      if (sessionId && this.sessionGate) {
        // Fase W2: session-bound admission through the canonical gate.
        sessionGateHandled = true;
        const gateOutcome = await this.sessionGate.evaluateCommand(sessionId, command, cwdInput);
        if (gateOutcome.outcome === 'BLOCKED_UNBOUND') {
          return JSON.stringify({ success: false, blocked: true, reason: 'session-not-bound' });
        }
        if (gateOutcome.outcome === 'BLOCKED_EPHEMERAL') {
          return JSON.stringify({ success: false, blocked: true, reason: 'ephemeral-session' });
        }
        if (gateOutcome.outcome === 'BLOCKED_BY_POLICY') {
          return JSON.stringify({ success: false, blocked: true, reason: 'policy', ruleId: gateOutcome.ruleId });
        }
        if (gateOutcome.outcome === 'ESCAPE_BLOCKED') {
          return JSON.stringify({ success: false, blocked: true, reason: 'outside-workspace', escape: gateOutcome.escape });
        }
        if (gateOutcome.outcome === 'ESCAPE_DECIDED') {
          if (gateOutcome.decision !== 'approved') {
            return JSON.stringify({
              success: false,
              blocked: true,
              reason: 'outside-workspace',
              hitl: {
                decision: gateOutcome.decision,
                denialCount: gateOutcome.denialCount ?? null,
                circuitBreakerTripped: gateOutcome.circuitBreakerTripped ?? false,
              },
            });
          }
          hitl = { decision: 'approved' };
          workspaceRoot = gateOutcome.escape.rootPath;
          workspaceId = path.basename(gateOutcome.escape.rootPath);
        } else {
          workspaceRoot = gateOutcome.workspaceRoot;
          workspaceId = gateOutcome.workspaceId;
          cwdInput = gateOutcome.cwd;
        }
      } else {
        workspaceRoot = WorkspaceResolver.resolve(null);
        workspaceId = path.basename(workspaceRoot);
      }

      // 1. Classify command to determine riskLevel for audit logs
      const riskLevel = this.classifier.classify(command, path.resolve(workspaceRoot, cwdInput), workspaceRoot);

      // Revalidate trust at run-time if the workspace has trust configured
      const trustService = await TrustedWorkspaceService.getInstance();
      const trustEntry = trustService.getTrustEntry(workspaceId);
      if (trustEntry) {
        const loaded = trustService.loadTrust(workspaceId, workspaceRoot);
        if (!loaded || !loaded.trusted) {
          return JSON.stringify({
            success: false,
            error: 'Execution blocked: trust for this workspace was revoked, expired, or the root path changed.'
          });
        }
      }

      // Block out-of-workspace execution at run-time (legacy path only; the
      // session gate already adjudicated escapes for session flows).
      if (!sessionGateHandled) {
        const isOutside = riskLevel === 'CRITICAL' && this.isCommandOrCwdOutside(command, path.resolve(workspaceRoot, cwdInput), workspaceRoot);
        if (isOutside) {
          return JSON.stringify({
            success: false,
            error: 'Execution blocked: command or directory is outside the workspace.'
          });
        }
      }

      // Re-verify task mandate validity at runtime
      const mandateService = WorkspaceTaskMandateService.getInstance();
      const activeMandate = mandateService.getActiveMandate(workspaceId);
      if (activeMandate) {
        const checkResult = mandateService.checkCommandApproval(workspaceId, workspaceRoot, command, path.resolve(workspaceRoot, cwdInput), riskLevel);
        if (!checkResult.allowed) {
          return JSON.stringify({
            success: false,
            error: `Execution blocked: command violates the active task mandate (${checkResult.reason})`
          });
        }
      }

      // 2. Atomically verify and consume the approval
      const isApproved = await this.approvalService.consumeApproval(workspaceId, command, operationId);
      if (!isApproved) {
        return JSON.stringify({
          success: false,
          error: 'Unauthorized operation. The operationId is invalid, expired, or approval was not granted.'
        });
      }

      // 3. Execute command via process runner
      const result = await this.runnerService.executeCommand(command, cwdInput, workspaceRoot, timeoutMs, riskLevel);

      return JSON.stringify({
        success: true,
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
        durationMs: result.durationMs,
        timeoutFlag: result.timeoutFlag,
        truncatedFlag: result.truncatedFlag,
        ...(hitl ? { hitl } : {})
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Workspace Command Run] process execution failed', error);
    return JSON.stringify({
        success: false,
        error: `Command execution failed: ${err.message || error}`
      });
  }
  }

  private isCommandOrCwdOutside(command: string, cwd: string, workspaceRoot: string): boolean {
    const resolvedRoot = path.resolve(workspaceRoot);
    const resolvedCwd = path.resolve(cwd);

    const isPathOutside = (target: string, root: string): boolean => {
      const relative = path.relative(root, target);
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        return true;
      }
      const normalizedTarget = target.replace(/\\/g, '/').toLowerCase();
      const normalizedRoot = root.replace(/\\/g, '/').toLowerCase();
      return !normalizedTarget.startsWith(normalizedRoot + '/') && normalizedTarget !== normalizedRoot;
    };

    if (isPathOutside(resolvedCwd, resolvedRoot)) {
      return true;
    }

    const tokens = command.split(/\s+/u);
    for (const token of tokens) {
      if (token.includes('/') || token.includes('\\') || token.startsWith('.')) {
        try {
          const resolved = path.resolve(resolvedCwd, token);
          if (isPathOutside(resolved, resolvedRoot)) {
            return true;
          }
        } catch (error: unknown) {// ignore parsing failures
      logger.warn('[Workspace Command Run] lifecycle operation failed', error);
    }
      }
    }

    return false;
  }
}
