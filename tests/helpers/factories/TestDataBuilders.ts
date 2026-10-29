/**
 * Central Test Data Builders (Object Mother Pattern) for Zavorth.
 *
 * Provides strongly typed, contract-compliant mock factories for core domain entities.
 * When domain contracts evolve with new fields, updating these factories preserves
 * backward compatibility across thousands of test suites automatically.
 */

import type { PlatformCapability, PlatformKey } from '../../../src/contracts/core/PlatformContract.js';

export interface MockTask {
  id: string;
  type: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  payload: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  metadata?: Record<string, unknown>;
}

export interface MockChannelMessage {
  id: string;
  channel: string;
  senderId: string;
  recipientId?: string;
  text: string;
  timestamp: number;
  attachments?: Array<{ type: string; url: string; name?: string }>;
  metadata?: Record<string, unknown>;
}

export interface MockTenantContext {
  tenantId: string;
  userId: string;
  role: string;
  permissions: string[];
}

export interface MockApprovalRequest {
  id: string;
  actorId: string;
  actionClass: 'observe' | 'local_write' | 'local_execute' | 'external_comm' | 'monetary' | 'irreversible';
  resource: string;
  decision: 'pending' | 'approved' | 'denied' | 'deferred';
  timestamp: number;
}

export interface MockReceipt {
  receiptId: string;
  action: string;
  status: 'ok' | 'fail';
  hash: string;
  timestamp: number;
  actor: string;
}

/**
 * Builds a valid contract-compliant MockTask.
 */
export function buildMockTask(overrides: Partial<MockTask> = {}): MockTask {
  const now = Date.now();
  return {
    id: `task-${Math.random().toString(36).substring(2, 9)}`,
    type: 'default-test-task',
    status: 'pending',
    payload: {},
    createdAt: now,
    updatedAt: now,
    metadata: {},
    ...overrides,
  };
}

/**
 * Builds a valid contract-compliant MockChannelMessage.
 */
export function buildMockChannelMessage(overrides: Partial<MockChannelMessage> = {}): MockChannelMessage {
  return {
    id: `msg-${Math.random().toString(36).substring(2, 9)}`,
    channel: 'cli',
    senderId: 'user-default',
    text: 'Test message body',
    timestamp: Date.now(),
    attachments: [],
    metadata: {},
    ...overrides,
  };
}

/**
 * Builds a valid contract-compliant MockTenantContext.
 */
export function buildMockTenantContext(overrides: Partial<MockTenantContext> = {}): MockTenantContext {
  return {
    tenantId: 'tenant-default-01',
    userId: 'user-default-01',
    role: 'operator',
    permissions: ['all'],
    ...overrides,
  };
}

/**
 * Builds a valid contract-compliant MockApprovalRequest.
 */
export function buildMockApprovalRequest(overrides: Partial<MockApprovalRequest> = {}): MockApprovalRequest {
  return {
    id: `approval-${Math.random().toString(36).substring(2, 9)}`,
    actorId: 'operator-default',
    actionClass: 'local_write',
    resource: '/workspace/test',
    decision: 'pending',
    timestamp: Date.now(),
    ...overrides,
  };
}

/**
 * Builds a valid contract-compliant MockReceipt.
 */
export function buildMockReceipt(overrides: Partial<MockReceipt> = {}): MockReceipt {
  return {
    receiptId: `rcpt-${Math.random().toString(36).substring(2, 9)}`,
    action: 'fs:write',
    status: 'ok',
    hash: '0000000000000000000000000000000000000000000000000000000000000000',
    timestamp: Date.now(),
    actor: 'Thea',
    ...overrides,
  };
}

/**
 * Builds a valid contract-compliant PlatformCapability.
 */
export function buildMockPlatformCapability(overrides: Partial<PlatformCapability> = {}): PlatformCapability {
  return {
    platform: 'cli' as PlatformKey,
    implementationState: 'full',
    readiness: 'ready',
    configured: true,
    transport: 'local',
    envKeys: [],
    notes: ['Automated test capability'],
    ...overrides,
  };
}
