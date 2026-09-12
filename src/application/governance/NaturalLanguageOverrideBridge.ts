import { ALWAYS_BLOCKED_TOOL_IDENTIFIERS } from '../../domain/governance/posture/ApprovalPostureContract.js';
import { SessionApprovalLeaseCoordinator } from './SessionApprovalLeaseCoordinator.js';

export type NaturalLanguageOverrideIntent = {
  kind: 'focus_mode' | 'temporary_permission';
  durationMinutes: number;
  targetTools: string[];
  rawUtterance: string;
};

export class NaturalLanguageOverrideBridge {
  constructor(private readonly leaseCoordinator: SessionApprovalLeaseCoordinator = new SessionApprovalLeaseCoordinator()) {}

  public parseOverride(utterance: string): NaturalLanguageOverrideIntent | null {
    const text = String(utterance || '').trim().toLowerCase();
    if (!text) {
      return null;
    }

    const isFocusMode = text.includes('focus mode') || text.includes('modo foco');
    const isAllowEdits = text.includes('allow edit') || text.includes('allow workspace') || text.includes('permitir escrita') || text.includes('permitir edicao');

    if (!isFocusMode && !isAllowEdits) {
      return null;
    }

    let durationMinutes = 30;
    const minuteMatch = text.match(/(\d+)\s*(?:m|min|minuto|minutes)/i);
    const hourMatch = text.match(/(\d+)\s*(?:h|hora|hour)/i);
    if (minuteMatch && minuteMatch[1]) {
      durationMinutes = Math.min(1440, Math.max(5, parseInt(minuteMatch[1], 10)));
    } else if (hourMatch && hourMatch[1]) {
      durationMinutes = Math.min(1440, Math.max(5, parseInt(hourMatch[1], 10) * 60));
    }

    const targetTools = isFocusMode
      ? ['read_file', 'workspace.read', 'workspace.diff', 'workspace.write', 'web_search']
      : ['workspace.write', 'file.write', 'edit_file'];

    return {
      kind: isFocusMode ? 'focus_mode' : 'temporary_permission',
      durationMinutes,
      targetTools: targetTools.filter((tool) => !ALWAYS_BLOCKED_TOOL_IDENTIFIERS.has(tool.toLowerCase())),
      rawUtterance: utterance,
    };
  }

  public applyOverride(
    subjectId: string,
    workspaceId: string,
    utterance: string,
    currentTimeIso?: string,
  ): Array<{ tool: string; leaseId: string; expiresAt: string }> | null {
    const intent = this.parseOverride(utterance);
    if (!intent) {
      return null;
    }

    const granted: Array<{ tool: string; leaseId: string; expiresAt: string }> = [];
    for (const tool of intent.targetTools) {
      if (ALWAYS_BLOCKED_TOOL_IDENTIFIERS.has(tool.toLowerCase())) {
        continue;
      }
      const lease = this.leaseCoordinator.grantSessionLease({
        subjectId,
        workspaceId,
        toolQualifiedName: tool,
        durationMinutes: intent.durationMinutes,
        reason: `Conversational natural language override: "${intent.rawUtterance}"`,
        riskClass: 'medium',
        currentTimeIso,
      });
      granted.push({
        tool,
        leaseId: lease.leaseId,
        expiresAt: lease.expiresAt,
      });
    }

    return granted;
  }
}
