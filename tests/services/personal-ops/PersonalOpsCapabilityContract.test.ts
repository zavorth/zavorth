import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  adapterSupportsCapability,
  PERSONAL_OPS_CAPABILITY_CATALOG,
  resolvePersonalOpsCapability,
  type ZavorthPersonalOpsCapabilityDescriptor,
} from '../../../src/services/personal-ops/PersonalOpsCapabilityContract.js';
import { ZavorthPersonalOpsRuntimeService } from '../../../src/services/ZavorthPersonalOpsRuntimeService.js';
import { ZavorthRuntimeSecureIntegrationService } from '../../../src/services/ZavorthRuntimeSecureIntegrationService.js';
import { ZavorthRuntimeStateBusService } from '../../../src/services/ZavorthRuntimeStateBusService.js';

describe('PersonalOpsCapabilityContract', () => {
  it('resolves every canonical operation with the legacy method mapping', () => {
    const expected: Record<string, string> = {
      'email.read': 'readEmail',
      'email.move': 'moveEmail',
      'email.delete': 'deleteEmail',
      'email.mark-read': 'markEmailRead',
      'email.mark-unread': 'markEmailUnread',
      'email.flag': 'flagEmail',
      'email.unflag': 'unflagEmail',
      'email.list-folders': 'listEmailFolders',
      'email.create-folder': 'createEmailFolder',
      'email.draft': 'draftEmail',
      'email.send': 'sendEmail',
      'calendar.read': 'readCalendar',
      'calendar.create-event': 'createCalendarEvent',
      'calendar.update-event': 'updateCalendarEvent',
      'calendar.delete-event': 'deleteCalendarEvent',
      'calendar.get-event': 'getCalendarEvent',
      'calendar.list-calendars': 'listCalendars',
      'task.read': 'readTasks',
      'task.create': 'createTask',
      'task.update': 'updateTask',
    };

    expect(PERSONAL_OPS_CAPABILITY_CATALOG).toHaveLength(Object.keys(expected).length);
    for (const [operation, adapterMethod] of Object.entries(expected)) {
      const capability = resolvePersonalOpsCapability(operation);
      expect(capability).not.toBeNull();
      expect(capability!.adapterMethod).toBe(adapterMethod);
      expect(capability!.previewPolicy).toBe('redacted-summary');
      expect(Array.isArray(capability!.parameters)).toBe(true);
    }
  });

  it('returns null for unknown operations', () => {
    expect(resolvePersonalOpsCapability('email.archive')).toBeNull();
    expect(resolvePersonalOpsCapability('')).toBeNull();
  });

  it('gates capability execution by adapter declaration and method', () => {
    const base: Record<string, unknown> = { readEmail: async () => ({}) };
    const capability = PERSONAL_OPS_CAPABILITY_CATALOG[0];

    expect(adapterSupportsCapability(base, capability)).toBe(true);

    const declaringAdapter = {
      readEmail: async () => ({}),
      capabilities: () => [] as readonly ZavorthPersonalOpsCapabilityDescriptor[],
    };
    expect(adapterSupportsCapability(declaringAdapter, capability)).toBe(false);

    const declaringAdapterWithMatch = {
      readEmail: async () => ({}),
      capabilities: () => [capability],
    };
    expect(adapterSupportsCapability(declaringAdapterWithMatch, capability)).toBe(true);

    const missingMethod = {
      capabilities: () => [capability],
    };
    expect(adapterSupportsCapability(missingMethod, capability)).toBe(false);
  });
});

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

class ExtendedEmailAdapter {
  public readonly archives: Array<Record<string, unknown>> = [];

  public capabilities(): readonly ZavorthPersonalOpsCapabilityDescriptor[] {
    return [
      {
        operation: 'email.archive',
        kind: 'email',
        label: 'archive email thread',
        adapterMethod: 'archiveEmail',
        riskClass: 'write',
        previewPolicy: 'redacted-summary',
        parameters: [
          { name: 'messageId', type: 'string', required: true, description: 'Message identifier to archive.' },
        ],
      },
    ];
  }

  public async archiveEmail(input: { payload: Record<string, unknown> }) {
    this.archives.push(input.payload);
    return { archived: true, messageId: input.payload.messageId };
  }
}

function makeExtendedRuntime() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-personal-ops-capability-'));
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
  const emailAdapter = new ExtendedEmailAdapter();
  const service = new ZavorthPersonalOpsRuntimeService({
    runtimeStateBus: bus,
    secureIntegration,
    adapters: {
      google: emailAdapter,
    },
    now,
  });
  return { service, bus, emailAdapter };
}

function approve(bus: ZavorthRuntimeStateBusService, operation: string, connectorId: string): string {
  const result = bus.dispatch({
    type: 'sync-command',
    approved: true,
    source: 'personal-ops-capability-test',
    payload: {
      metadata: {
        approvalScope: 'personal-ops',
        operation,
        connectorId,
      },
    },
  });
  return result.receipt.id;
}

describe('ZavorthPersonalOpsRuntimeService capability extension', () => {
  it('blocks operations that no adapter declares', async () => {
    const { service } = makeExtendedRuntime();
    service.connectAccount({
      kind: 'email',
      provider: 'google',
      accountEmail: 'ana@example.com',
      accessToken: 'token-x',
      approved: true,
      profile: 'personal',
    });

    const result = await service.executeOperation({
      operation: 'email.search-advanced',
      connectorId: 'email:ana-example-com',
      approved: true,
      profile: 'personal',
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('blocked');
    expect(result.error).toBe('personal_ops_operation_unsupported');
  });

  it('exposes canonical plus adapter-declared capabilities via listCapabilities', () => {
    const { service } = makeExtendedRuntime();

    const capabilities = service.listCapabilities();

    expect(capabilities).toHaveLength(PERSONAL_OPS_CAPABILITY_CATALOG.length + 1);
    expect(capabilities.some((capability) => capability.operation === 'email.archive')).toBe(true);
    expect(capabilities.filter((capability) => capability.operation === 'email.read')).toHaveLength(1);
  });

  it('executes adapter-declared extension operations through the approval plane', async () => {
    const { service, bus, emailAdapter } = makeExtendedRuntime();
    service.connectAccount({
      kind: 'email',
      provider: 'google',
      accountEmail: 'ana@example.com',
      accessToken: 'token-y',
      approved: true,
      profile: 'personal',
    });

    const capability = service.listCapabilities().find((entry) => entry.operation === 'email.archive');
    expect(capability).toBeDefined();
    expect(capability!.riskClass).toBe('write');

    const approvalId = approve(bus, 'email.archive', 'email:ana-example-com');
    const result = await service.executeOperation({
      operation: 'email.archive',
      connectorId: 'email:ana-example-com',
      approvalId,
      approved: true,
      payload: { messageId: 'msg-123' },
      profile: 'personal',
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('applied');
    expect(result.result).toMatchObject({ archived: true, messageId: 'msg-123' });
    expect(emailAdapter.archives).toHaveLength(1);
    expect(result.receipt.operation).toBe('email.archive');
    expect(result.receipt.approval.approved).toBe(true);
  });

  it('blocks adapter capabilities whose method is missing at execution time', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-personal-ops-missing-method-'));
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
    const incompleteAdapter = {
      capabilities: () => [
        {
          operation: 'email.translate',
          kind: 'email',
          label: 'translate email',
          adapterMethod: 'translateEmail',
          riskClass: 'write' as const,
          previewPolicy: 'redacted-summary' as const,
          parameters: [],
        },
      ],
    };
    const service = new ZavorthPersonalOpsRuntimeService({
      runtimeStateBus: bus,
      secureIntegration,
      adapters: { google: incompleteAdapter },
      now,
    });

    service.connectAccount({
      kind: 'email',
      provider: 'google',
      accountEmail: 'ana@example.com',
      accessToken: 'token-z',
      approved: true,
      profile: 'personal',
    });
    const approvalId = approve(bus, 'email.translate', 'email:ana-example-com');
    const blocked = await service.executeOperation({
      operation: 'email.translate',
      connectorId: 'email:ana-example-com',
      approvalId,
      approved: true,
      profile: 'personal',
    });

    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe('blocked');
    expect(blocked.error).toBe('personal_ops_adapter_not_available');
  });
});
