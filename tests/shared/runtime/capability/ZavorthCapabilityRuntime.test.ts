import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ZavorthCapabilityRuntime } from '../../../../src/shared/runtime/capability/ZavorthCapabilityRuntime.js';
import { ZavorthRuntimeSecureIntegrationService } from '../../../../src/domain/ecosystem/application/ZavorthRuntimeSecureIntegrationService.js';
import { ZavorthRuntimeStateBusService } from '../../../../src/domain/infrastructure/application/ZavorthRuntimeStateBusService.js';

class MemorySecureStorage {
  public readonly secrets = new Map<string, string>();

  public writeSecret(name: string, value: string | null | undefined): boolean {
    if (!value) return false;
    this.secrets.set(name, String(value));
    return true;
  }

  public readSecret(name: string): string | null {
    return this.secrets.get(name) || null;
  }
}

class RecordingCapabilityProvider {
  public readonly sends: Array<Record<string, unknown>> = [];
  public readonly reads: Array<Record<string, unknown>> = [];
  public readonly taskCreates: Array<Record<string, unknown>> = [];

  public capabilities() {
    return [
      {
        id: 'external.read',
        provider: 'external',
        label: 'read records',
        adapterMethod: 'readEmail',
        riskClass: 'read' as const,
        previewPolicy: 'redacted-summary' as const,
        parameters: [],
      },
      {
        id: 'external.send',
        provider: 'external',
        label: 'send record',
        adapterMethod: 'sendEmail',
        riskClass: 'send' as const,
        previewPolicy: 'redacted-summary' as const,
        parameters: [],
      },
    ];
  }

  public async readEmail(input: { payload: Record<string, unknown> }) {
    this.reads.push(input.payload);
    return { messageIds: ['msg-1'], count: 1 };
  }

  public async sendEmail(input: { payload: Record<string, unknown> }) {
    this.sends.push(input.payload);
    return { messageId: 'sent-1' };
  }

  public async draftEmail(input: { payload: Record<string, unknown> }) {
    return { draftId: 'draft-1' };
  }

  public async createTask(input: { payload: Record<string, unknown> }) {
    this.taskCreates.push(input.payload);
    return { taskId: 'task-1' };
  }
}

function makeRuntime() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-capability-runtime-'));
  const now = () => new Date('2026-06-10T15:00:00.000Z');
  const bus = new ZavorthRuntimeStateBusService({
    stateFilePath: path.join(root, 'runtime-state.json'),
    now,
  });
  const secureStorage = new MemorySecureStorage();
  const secureIntegration = new ZavorthRuntimeSecureIntegrationService({
    runtimeStateBus: bus,
    secureStorage,
    now,
  });
  const provider = new RecordingCapabilityProvider();
  const service = new ZavorthCapabilityRuntime({
    runtimeStateBus: bus,
    secureIntegration,
    providers: { external: provider },
    now,
  });
  return { service, bus, secureStorage, provider };
}

function approveCapability(bus: ZavorthRuntimeStateBusService, input: { capabilityId: string; connectionId: string }): string {
  const result = bus.dispatch({
    type: 'sync-command',
    approved: true,
    source: 'capability-approval-test',
    payload: {
      metadata: {
        approvalScope: 'capability',
        capabilityId: input.capabilityId,
        connectionId: input.connectionId,
      },
    },
  });
  return result.receipt.id;
}

describe('ZavorthCapabilityRuntime (dissolution of personal ops)', () => {
  it('registers a governed capability connection with sanitized state and vaulted secrets', () => {
    const { service, secureStorage } = makeRuntime();

    const result = service.connect({
      provider: 'external',
      accountEmail: 'ana@example.com',
      label: 'External API',
      accessToken: 'xa29-access',
      refreshToken: 'refresh-secret',
      approved: true,
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('configured');
    expect(result.connection).toMatchObject({
      id: 'external:ana-example-com',
      status: 'configured',
      enabled: true,
    });
    expect(secureStorage.readSecret('capability.external.external-ana-example-com.accessToken')).toBe('xa29-access');
    expect(JSON.stringify(result)).not.toContain('xa29-access');
    expect(JSON.stringify(result)).not.toContain('refresh-secret');
  });

  it('returns a preview and blocks providers when capability execution lacks approval', async () => {
    const { service, provider } = makeRuntime();
    service.connect({
      provider: 'external',
      accountEmail: 'ana@example.com',
      accessToken: 'token',
      approved: true,
    });

    const result = await service.execute({
      capabilityId: 'external.send',
      connectionId: 'external:ana-example-com',
      payload: { to: ['bob@example.com'], body: 'private body' },
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('pending-approval');
    expect(result.preview.requiresApproval).toBe(true);
    expect(result.approval.approvalId).toMatch(/^capability-approval-/);
    expect(provider.sends).toHaveLength(0);
    expect(JSON.stringify(result.receipt)).not.toContain('private body');
  });

  it('executes through the approval envelope with receipt', async () => {
    const { service, bus, provider } = makeRuntime();
    service.connect({
      provider: 'external',
      accountEmail: 'ana@example.com',
      accessToken: 'token',
      approved: true,
    });

    const approvalId = approveCapability(bus, {
      capabilityId: 'external.send',
      connectionId: 'external:ana-example-com',
    });
    const result = await service.execute({
      capabilityId: 'external.send',
      connectionId: 'external:ana-example-com',
      approvalId,
      approved: true,
      payload: { to: ['bob@example.com'] },
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('applied');
    expect(result.result).toMatchObject({ messageId: 'sent-1' });
    expect(provider.sends).toHaveLength(1);
    expect(result.receipt.capabilityId).toBe('external.send');
    expect(result.receipt.approval.approved).toBe(true);
  });
});
