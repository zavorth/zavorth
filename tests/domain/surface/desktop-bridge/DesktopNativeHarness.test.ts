import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { DesktopTurnLoopBridgeService, type DesktopTurnStreamEvent } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopTurnLoopBridgeService.js';
import { DesktopToolSchemaSurfaceService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopToolSchemaSurfaceService.js';
import { DesktopSessionResumeCompactionService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopSessionResumeCompactionService.js';
import { DesktopStatusBridgeService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopStatusBridgeService.js';
import { DesktopApprovalBridgeService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopApprovalBridgeService.js';
import { DesktopKanbanBridgeService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopKanbanBridgeService.js';
import { DesktopConfigBridgeService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopConfigBridgeService.js';
import { DesktopCommandBridgeService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopCommandBridgeService.js';
import { DesktopMemoryBridgeService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopMemoryBridgeService.js';
import { DesktopVoiceBridgeService } from '../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopVoiceBridgeService.js';

describe('Phase 23 Native Desktop Harness Bridge Services', () => {
  describe('DesktopTurnLoopBridgeService', () => {
    it('should submit turn, broadcast progressive deltas, and return receipt', async () => {
      const mockChannelRuntime = {
        processMessage: jest.fn().mockResolvedValue({
          text: 'Hello from Zavorth Sovereign Harness!',
          actions: ['action-1'],
        }),
      };

      const bridge = new DesktopTurnLoopBridgeService(mockChannelRuntime as any);
      const events: DesktopTurnStreamEvent[] = [];
      const unsubscribe = bridge.subscribe((evt) => events.push(evt));

      const receipt = await bridge.submitTurn({
        sessionId: 'session-unit-1',
        text: 'Explain quantum computing',
      });

      unsubscribe();

      expect(receipt.turnId).toBeDefined();
      expect(receipt.status).toBe('succeeded');
      expect(receipt.textLength).toBeGreaterThan(0);
      expect(events.some((e) => e.type === 'message.start')).toBe(true);
      expect(events.some((e) => e.type === 'message.delta')).toBe(true);
      expect(events.some((e) => e.type === 'message.complete')).toBe(true);
    });

    it('should support live steering on active turn', async () => {
      const mockChannelRuntime = {
        processMessage: jest.fn().mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve({ text: 'Done' }), 50))
        ),
      };

      const bridge = new DesktopTurnLoopBridgeService(mockChannelRuntime as any);
      const turnPromise = bridge.submitTurn({
        sessionId: 'session-steer-1',
        text: 'Working...',
      });

      expect(bridge.isTurnActive('session-steer-1')).toBe(true);
      const steered = bridge.steerTurn({
        sessionId: 'session-steer-1',
        text: 'Focus on concise output',
      });
      expect(steered).toBe(true);

      await turnPromise;
      expect(bridge.isTurnActive('session-steer-1')).toBe(false);
    });

    it('should support cooperative turn interruption', async () => {
      const mockChannelRuntime = {
        processMessage: jest.fn().mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve({ text: 'Done' }), 100))
        ),
      };

      const bridge = new DesktopTurnLoopBridgeService(mockChannelRuntime as any);
      const turnPromise = bridge.submitTurn({
        sessionId: 'session-abort-1',
        text: 'Long task...',
      });

      const aborted = bridge.abortTurn({ sessionId: 'session-abort-1', reason: 'user-cancel' });
      expect(aborted).toBe(true);

      const receipt = await turnPromise;
      expect(receipt.status === 'interrupted' || receipt.status === 'succeeded').toBe(true);
    });
  });

  describe('DesktopToolSchemaSurfaceService', () => {
    it('should provide typed schemas and toolsets', () => {
      const mockToolCatalog = {
        listTools: jest.fn().mockReturnValue([
          {
            id: 'read_file',
            label: 'read_file',
            group: 'workspace',
            description: 'Read file contents from filesystem',
            securityRisk: 'low',
            requiresConfirmation: false,
          },
        ]),
        getToolDefinitions: jest.fn().mockReturnValue([
          {
            name: 'read_file',
            description: 'Read file contents from filesystem',
            parameters: {
              type: 'object',
              properties: {
                filePath: { type: 'string', description: 'Path to file' },
              },
              required: ['filePath'],
            },
          },
        ]),
      };

      const surface = new DesktopToolSchemaSurfaceService(mockToolCatalog as any);
      const schemas = surface.getToolSchemas();
      expect(schemas.length).toBe(1);
      expect(schemas[0].id).toBe('read_file');
      expect(schemas[0].parameters.properties.filePath.type).toBe('string');

      const toolsets = surface.getToolsets();
      expect(toolsets.length).toBeGreaterThanOrEqual(1);
      expect(toolsets[0].tools).toContain('read_file');
    });
  });

  describe('DesktopSessionResumeCompactionService', () => {
    it('should resume session and compact trajectory with sha256 audit receipt', async () => {
      const bridge = new DesktopSessionResumeCompactionService();
      const resume = await bridge.resumeSession({ sessionId: 'test-session-resume' });
      expect(resume.session_id).toBe('test-session-resume');
      expect(resume.running).toBe(false);

      const compaction = await bridge.compactSession({
        sessionId: 'test-session-resume',
        targetTokenBudget: 2000,
      });
      expect(compaction.receiptId).toBeDefined();
      expect(compaction.sha256Digest).toBeDefined();
      expect(compaction.sha256Digest.length).toBe(64);
    });
  });

  describe('DesktopStatusBridgeService', () => {
    it('should return version 2.0.0, runtime status, and dual envelope', async () => {
      const statusBridge = new DesktopStatusBridgeService();
      const status = await statusBridge.getStatus();

      expect(status.ok).toBe(true);
      expect(status.version).toBe('2.0.0');
      expect(status.status).toBe('ok');
      expect(status.runtime).toBe('zavorth-native');
      expect(typeof status.uptime).toBe('number');
    });
  });

  describe('DesktopApprovalBridgeService', () => {
    it('should list approvals and resolve with cryptographic receipt', async () => {
      const mockPermissionService = {
        listRequests: jest.fn().mockResolvedValue([
          {
            id: 'req-1',
            executor: 'bash',
            requested_value: 'rm -rf /tmp/cache',
            status: 'pending',
            reason: 'Clean cache',
            created_at: new Date().toISOString(),
          },
        ]),
        approveRequest: jest.fn().mockResolvedValue({ id: 'req-1', status: 'approved' }),
      };

      const approvalBridge = new DesktopApprovalBridgeService(mockPermissionService as any);
      const list = await approvalBridge.listApprovals();
      expect(list.length).toBe(1);
      expect(list[0].id).toBe('req-1');

      const receipt = await approvalBridge.resolveApproval({
        requestId: 'req-1',
        decision: 'approved',
      });

      expect(receipt.receiptId).toBeDefined();
      expect(receipt.decision).toBe('approved');
      expect(receipt.sha256Digest.length).toBe(64);
    });
  });

  describe('DesktopKanbanBridgeService', () => {
    it('should create, move, and assign kanban tasks', () => {
      const kanban = new DesktopKanbanBridgeService();
      const task = kanban.createTask({
        title: 'Refactor UI Harness',
        priority: 'HIGH',
      });

      expect(task.id).toBeDefined();
      expect(task.title).toBe('Refactor UI Harness');
      expect(task.column).toBe('READY');

      const moved = kanban.moveTask(task.id, 'RUNNING');
      expect(moved?.column).toBe('RUNNING');

      const assigned = kanban.assignTask(task.id, 'subagent-alpha');
      expect(assigned?.assigneeSubagentId).toBe('subagent-alpha');

      const state = kanban.getBoardState();
      expect(state.totalTasks).toBe(1);
    });
  });

  describe('DesktopConfigBridgeService & DesktopCommandBridgeService', () => {
    it('should return config schema, defaults, and command list', () => {
      const configBridge = new DesktopConfigBridgeService();
      const schema = configBridge.getSchema();
      expect(schema.schema.properties).toBeDefined();

      const defaults = configBridge.getDefaults();
      expect(defaults).toBeDefined();

      const cmdBridge = new DesktopCommandBridgeService();
      const commands = cmdBridge.listCommands();
      expect(Array.isArray(commands)).toBe(true);
    });
  });

  describe('DesktopMemoryBridgeService & DesktopVoiceBridgeService', () => {
    it('should return memory status and handle voice sessions', async () => {
      const memoryBridge = new DesktopMemoryBridgeService();
      const memStatus = await memoryBridge.getMemoryStatus();
      expect(memStatus.active).toBe('zavorth-native-mnemos');

      const voiceBridge = new DesktopVoiceBridgeService();
      const voiceStatus = await voiceBridge.getStatus();
      expect(voiceStatus.ready).toBe(true);
    });
  });
});
