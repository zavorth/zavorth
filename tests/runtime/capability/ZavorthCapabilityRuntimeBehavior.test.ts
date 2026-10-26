import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthCapabilityRuntime } from '../../../src/shared/runtime/capability/ZavorthCapabilityRuntime.js';
import { buildNamespacedCapabilities } from '../../../src/shared/runtime/capability/ZavorthCapabilityContract.js';
import { ZavorthRuntimeSecureIntegrationService } from '../../../src/domain/ecosystem/application/ZavorthRuntimeSecureIntegrationService.js';
import { ZavorthRuntimeStateBusService } from '../../../src/domain/infrastructure/application/ZavorthRuntimeStateBusService.js';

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

class MemoryCapabilityProvider {
  public readonly reads: unknown[] = [];
  public readonly drafts: unknown[] = [];
  public readonly sends: unknown[] = [];
  public readonly calendarCreates: unknown[] = [];
  public readonly taskCreates: unknown[] = [];
  public readonly taskUpdates: unknown[] = [];

  public capabilities() {
    return buildNamespacedCapabilities('office-mail');
  }

  public async readEmail(input: unknown) {
    this.reads.push(input);
    return { messageIds: ['email-1'], count: 1 };
  }

  public async draftEmail(input: unknown) {
    this.drafts.push(input);
    return { draftId: 'draft-1' };
  }

  public async sendEmail(input: unknown) {
    this.sends.push(input);
    return { messageId: 'sent-1' };
  }

  public async createCalendarEvent(input: unknown) {
    this.calendarCreates.push(input);
    return { eventId: 'event-created-1' };
  }

  public async readTasks(input: unknown) {
    this.reads.push(input);
    return { taskIds: ['task-1'], count: 1 };
  }

  public async createTask(input: unknown) {
    this.taskCreates.push(input);
    return { taskId: 'task-created-1' };
  }

  public async updateTask(input: unknown) {
    this.taskUpdates.push(input);
    return { taskId: 'task-updated-1' };
  }
}

function makeRuntime() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-capability-behavior-'));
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
  const provider = new MemoryCapabilityProvider();
  const service = new ZavorthCapabilityRuntime({
    runtimeStateBus: bus,
    secureIntegration,
    providers: {
      'office-mail': provider,
    },
    now,
  });
  return { service, bus, secureStorage, provider };
}

function approveCapability(
  bus: ZavorthRuntimeStateBusService,
  input: { capabilityId: string; connectionId: string },
): string {
  const result = bus.dispatch({
    type: 'sync-command',
    approved: true,
    source: 'capability-behavior-test',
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

describe('ZavorthCapabilityRuntime behavior (migrated from the dissolved personal ops runtime)', () => {
  it('connects an account through secure storage and registers sanitized runtime state', () => {
    const { service, secureStorage } = makeRuntime();

    const result = service.connect({
      provider: 'office-mail',
      accountEmail: 'ana@example.com',
      label: 'Office Ana',
      accessToken: 'ya29.access-token',
      refreshToken: 'refresh-token',
      scopes: ['mail.read', 'mail.send'],
      approved: true,
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('configured');
    expect(result.connection).toMatchObject({
      id: 'office-mail:ana-example-com',
      status: 'configured',
      enabled: true,
    });
    expect(result.connection?.provider).toBe('office-mail');
    expect(secureStorage.readSecret('capability.office-mail.office-mail-ana-example-com.accessToken')).toBe('ya29.access-token');
    expect(JSON.stringify(result)).not.toContain('ya29.access-token');
    expect(JSON.stringify(result)).not.toContain('refresh-token');
  });

  it('does not store credentials until connection is explicitly approved', () => {
    const { service, secureStorage } = makeRuntime();

    const result = service.connect({
      provider: 'office-mail',
      accountEmail: 'ana@example.com',
      accessToken: 'access-no-approval',
      refreshToken: 'refresh-no-approval',
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('pending-approval');
    expect(secureStorage.readSecret('capability.office-mail.office-mail-ana-example-com.accessToken')).toBeNull();
    expect(JSON.stringify(result)).not.toContain('access-no-approval');
  });

  it('blocks execution without approval and publishes a governed preview', async () => {
    const { service, provider } = makeRuntime();
    service.connect({
      provider: 'office-mail',
      accountEmail: 'ana@example.com',
      accessToken: 'token',
      approved: true,
    });

    const result = await service.execute({
      capabilityId: 'office-mail.send',
      connectionId: 'office-mail:ana-example-com',
      payload: {
        to: ['bob@example.com'],
        subject: 'Assunto privado',
        body: 'conteudo privado que nao deve ir para receipt',
      },
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('pending-approval');
    expect(result.preview.requiresApproval).toBe(true);
    expect(result.approval.approvalId).toMatch(/^capability-approval-/);
    expect(provider.sends).toHaveLength(0);
    expect(JSON.stringify(result.receipt)).not.toContain('conteudo privado');
  });

  it('creates drafts without sending and sends only after approval', async () => {
    const { service, bus, provider } = makeRuntime();
    service.connect({
      provider: 'office-mail',
      accountEmail: 'ana@example.com',
      accessToken: 'token',
      approved: true,
    });

    const draftApprovalId = approveCapability(bus, {
      capabilityId: 'office-mail.draft',
      connectionId: 'office-mail:ana-example-com',
    });
    const sendApprovalId = approveCapability(bus, {
      capabilityId: 'office-mail.send',
      connectionId: 'office-mail:ana-example-com',
    });
    const draft = await service.execute({
      capabilityId: 'office-mail.draft',
      connectionId: 'office-mail:ana-example-com',
      approvalId: draftApprovalId,
      approved: true,
      payload: { to: ['bob@example.com'], subject: 'Rascunho', body: 'corpo privado do rascunho' },
    });
    const send = await service.execute({
      capabilityId: 'office-mail.send',
      connectionId: 'office-mail:ana-example-com',
      approvalId: sendApprovalId,
      approved: true,
      payload: { to: ['bob@example.com'], subject: 'Enviar', body: 'corpo privado do envio' },
    });

    expect(draft.ok).toBe(true);
    expect(draft.result).toMatchObject({ draftId: 'draft-1' });
    expect(send.ok).toBe(true);
    expect(send.result).toMatchObject({ messageId: 'sent-1' });
    expect(provider.drafts).toHaveLength(1);
    expect(provider.sends).toHaveLength(1);
    expect(JSON.stringify(draft.receipt)).not.toContain('corpo privado do rascunho');
    expect(JSON.stringify(send.receipt)).not.toContain('corpo privado do envio');
  });

  it('governs calendar and task writes with approval-backed receipts', async () => {
    const { service, bus, provider } = makeRuntime();
    service.connect({
      provider: 'office-mail',
      accountEmail: 'ana@example.com',
      accessToken: 'token',
      approved: true,
    });

    const blocked = await service.execute({
      capabilityId: 'office-mail.create_event',
      connectionId: 'office-mail:ana-example-com',
      payload: { title: 'Consulta', startsAt: '2026-06-11T10:00:00-03:00' },
    });
    const eventApprovalId = approveCapability(bus, {
      capabilityId: 'office-mail.create_event',
      connectionId: 'office-mail:ana-example-com',
    });
    const taskApprovalId = approveCapability(bus, {
      capabilityId: 'office-mail.update_task',
      connectionId: 'office-mail:ana-example-com',
    });
    const event = await service.execute({
      capabilityId: 'office-mail.create_event',
      connectionId: 'office-mail:ana-example-com',
      approvalId: eventApprovalId,
      approved: true,
      payload: { title: 'Consulta', startsAt: '2026-06-11T10:00:00-03:00' },
    });
    const task = await service.execute({
      capabilityId: 'office-mail.update_task',
      connectionId: 'office-mail:ana-example-com',
      approvalId: taskApprovalId,
      approved: true,
      payload: { taskId: 'task-123', title: 'Revisar PR', status: 'done' },
    });

    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe('pending-approval');
    expect(event.ok).toBe(true);
    expect(task.ok).toBe(true);
    expect(provider.calendarCreates).toHaveLength(1);
    expect(provider.taskUpdates).toHaveLength(1);
    expect(event.receipt.capabilityId).toBe('office-mail.create_event');
    expect(task.receipt.approval.approved).toBe(true);
  });

  it('listCapabilities merges declared capabilities from every registered provider', () => {
    const { service } = makeRuntime();
    const capabilities = service.listCapabilities();
    expect(capabilities.length).toBeGreaterThanOrEqual(20);
    expect(capabilities.some((capability) => capability.id === 'office-mail.send')).toBe(true);
    expect(capabilities.some((capability) => capability.id === 'office-mail.create_event')).toBe(true);
  });
});
