import { ApprovalPostureResolver } from '../../../domain/governance/posture/ApprovalPostureResolver.js';
import type {
  ApprovalPostureEvaluationInput,
  ApprovalPostureEvaluationResult,
  ApprovalPostureProfilePolicy,
} from '../../../domain/governance/posture/ApprovalPostureContract.js';
import { GrantVaultSqliteStore } from '../../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import {
  paintCliBadge,
  paintCliTone,
} from '../ZavorthCliVisualTheme.js';

export type ZavorthCliPostureOptions = {
  json?: boolean;
  profileId?: string;
  autonomyLevel?: 'conservative' | 'balanced' | 'advanced' | 'business' | 'owner';
  riskBudgetMode?: 'observer' | 'operator' | 'autopilot';
  workspace?: string;
};

const DEFAULT_INSPECT_TOOLS = [
  'read_file',
  'list_directory',
  'web_search',
  'get_datetime',
  'workspace.read',
  'workspace.diff',
  'workspace.write',
  'edit_file',
  'shell.exec',
  'bash',
  'git.commit',
  'provider.secret',
  'format_disk',
];

export class ZavorthCliPostureCommand {
  public execute(
    args: string[],
    options: ZavorthCliPostureOptions = {},
  ): { exitCode: number; output: string } {
    const isJson = options.json === true || args.includes('--json');
    const toolArg = args.find((a) => !a.startsWith('--') && a !== 'posture');

    const toolsToInspect = toolArg && toolArg !== 'all'
      ? [toolArg]
      : DEFAULT_INSPECT_TOOLS;

    const profilePolicy: ApprovalPostureProfilePolicy = {
      profileId: options.profileId || 'personal',
      approvalMode: options.profileId === 'developer' ? 'risk-based' : 'minimal',
      allowedCapabilities: ['read_file', 'list_directory', 'get_datetime', 'web_search', 'workspace.read', 'workspace.diff'],
      requireApprovalCapabilities: ['workspace.write', 'shell.exec', 'bash', 'edit_file', 'git.commit'],
    };

    const results: ApprovalPostureEvaluationResult[] = toolsToInspect.map((tool) => {
      const activeLeases = GrantVaultSqliteStore.findLeaseForSubjectToolWorkspace(
        'current-user',
        tool,
        options.workspace || process.cwd(),
      );
      const validLease = activeLeases.find((l) => !l.revokedAt && (!l.expiresAt || l.expiresAt > new Date().toISOString()));

      const input: ApprovalPostureEvaluationInput = {
        toolName: tool,
        profile: profilePolicy,
        autonomyLevel: options.autonomyLevel || 'balanced',
        riskBudgetMode: options.riskBudgetMode || 'operator',
        activeLease: validLease
          ? {
              leaseId: validLease.leaseId,
              subjectId: validLease.subjectId,
              workspaceId: validLease.workspaceId,
              toolQualifiedName: validLease.toolQualifiedName,
              durationMs: 1800000,
              expiresAt: validLease.expiresAt,
            }
          : null,
        currentTimeIso: new Date().toISOString(),
      };

      return ApprovalPostureResolver.resolve(input);
    });

    if (isJson) {
      return {
        exitCode: 0,
        output: JSON.stringify(
          {
            activeProfile: profilePolicy.profileId,
            autonomyLevel: options.autonomyLevel || 'balanced',
            riskBudgetMode: options.riskBudgetMode || 'operator',
            postures: results,
          },
          null,
          2,
        ) + '\n',
      };
    }

    const lines: string[] = [
      `${paintCliBadge('POSTURE', 'brand')} ${paintCliTone('Zavorth Unified Approval Posture', 'brand')}`,
      paintCliTone(`Profile: ${profilePolicy.profileId} | Autonomy: ${options.autonomyLevel || 'balanced'} | Risk Budget: ${options.riskBudgetMode || 'operator'}`, 'muted'),
      '',
      paintCliTone('TOOL'.padEnd(24) + 'DECISION'.padEnd(22) + 'SOURCE'.padEnd(22) + 'REASON', 'info'),
      '-'.repeat(90),
    ];

    for (const res of results) {
      const badge = res.decision === 'allow'
        ? paintCliBadge('ALLOW', 'success')
        : res.decision === 'blocked'
          ? paintCliBadge('BLOCKED', 'danger')
          : paintCliBadge('REQUIRES APPROVAL', 'warning');

      const toolFormatted = res.toolName.padEnd(24);
      const decisionFormatted = badge.padEnd(30);
      const sourceFormatted = res.source.padEnd(22);
      lines.push(`${toolFormatted}${decisionFormatted}${sourceFormatted}${res.reason}`);
    }

    lines.push('');
    return {
      exitCode: 0,
      output: lines.join('\n') + '\n',
    };
  }
}
