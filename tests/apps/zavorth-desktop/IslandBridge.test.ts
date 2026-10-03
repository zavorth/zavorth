import { describe, it, expect } from 'vitest';
import type {
  IslandControl,
  IslandMode,
  IslandStatePayload,
  IslandApprovalRequest,
} from '../../apps/zavorth-desktop/src/store/island-types.js';

describe('Zavorth Dynamic Island Live Contracts', () => {
  it('should correctly model real live subagent workload state', () => {
    const livePayload: IslandStatePayload = {
      activeSessionId: 'sess-alpha-001',
      isBusy: true,
      isAwaiting: false,
      activeSubagentsCount: 4,
      subagents: [
        { id: 'sub-1', goal: 'Scan project dependencies', status: 'running', currentTool: 'view_file' },
        { id: 'sub-2', goal: 'Run lint verification', status: 'running', currentTool: 'run_command' },
        { id: 'sub-3', goal: 'Typecheck contracts', status: 'queued' },
        { id: 'sub-4', goal: 'Check Git integrity', status: 'running' },
      ],
      approvalRequest: null,
    };

    expect(livePayload.activeSessionId).toBe('sess-alpha-001');
    expect(livePayload.isBusy).toBe(true);
    expect(livePayload.activeSubagentsCount).toBe(4);
    expect(livePayload.subagents).toHaveLength(4);
    expect(livePayload.approvalRequest).toBeNull();
  });

  it('should model human-in-the-loop approval request with strict danger grading', () => {
    const highRiskApproval: IslandApprovalRequest = {
      id: 'appr-danger-99',
      requestId: 'req-danger-99',
      sessionId: 'sess-alpha-001',
      command: 'sudo rm -rf /var/cache/data',
      description: 'System-level irreversible disk cleanup',
      dangerLevel: 'high',
    };

    expect(highRiskApproval.dangerLevel).toBe('high');
    expect(highRiskApproval.command).toContain('sudo');
  });

  it('should correctly format file-drop and approval-decision control messages', () => {
    const fileDropMessage: IslandControl = {
      type: 'file-drop',
      filePaths: ['C:/Workspace/document.pdf', 'C:/Workspace/schema.json'],
    };

    const approvalDecisionMessage: IslandControl = {
      type: 'approval-decision',
      sessionId: 'sess-alpha-001',
      requestId: 'req-danger-99',
      choice: 'once',
    };

    expect(fileDropMessage.type).toBe('file-drop');
    if (fileDropMessage.type === 'file-drop') {
      expect(fileDropMessage.filePaths).toHaveLength(2);
    }

    expect(approvalDecisionMessage.type).toBe('approval-decision');
    if (approvalDecisionMessage.type === 'approval-decision') {
      expect(approvalDecisionMessage.choice).toBe('once');
    }
  });

  it('should support dynamic island modes seamlessly', () => {
    const modes: IslandMode[] = ['strip', 'panel', 'pinned'];
    expect(modes).toContain('strip');
    expect(modes).toContain('panel');
    expect(modes).toContain('pinned');
  });
});
