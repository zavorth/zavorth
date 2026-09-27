/**
 * Behavior contracts for the interactive inquiry coordinator and lease bridge
 * (Fase 31, F31.2).
 *
 * The coordinator opens inquiries, awaits decisions asynchronously, handles
 * timeout and defer, and is idempotent (cannot double-open or double-resolve).
 * The lease bridge converts decisions into real leases in the vault with
 * receipts in the harness. Posture ceilings warn, never block (rule 21) —
 * except in conservative (safe mode). The duration parser handles both
 * structured suggestions and free-text write-ins.
 */

import {
  InteractiveInquiryCoordinator,
  InquiryLeaseBridge,
  type InquiryLeaseBridgeDeps,
} from '../../../src/application/interaction/index.js';
import type { InquiryPromptEntity } from '../../../src/domain/interaction/index.js';

function makeLeaseBridge(overrides?: Partial<InquiryLeaseBridgeDeps>): InquiryLeaseBridge {
  const leases: unknown[] = [];
  const receipts: unknown[] = [];
  return new InquiryLeaseBridge({
    vault: {
      createLease: (lease: unknown) => leases.push(lease),
      ...overrides?.vault,
    },
    harness: {
      recordDecisionReceipt: (params: unknown) => {
        receipts.push(params);
        return { receiptId: `receipt-test`, approvalId: 'test', choice: 'allow', scope: 'duration', resolvedBy: 'operator', resolvedAt: '2026-09-27T00:00:00.000Z' };
      },
      ...overrides?.harness,
    },
    now: () => new Date('2026-09-27T12:00:00.000Z'),
    ...overrides,
  });
}

function makePrompt(overrides?: Partial<InquiryPromptEntity>): InquiryPromptEntity {
  return {
    id: 'inq-1',
    correlationId: 'run-1',
    purpose: 'approval',
    title: 'Cache cleanup approval',
    questions: [
      {
        id: 'q-duration',
        question: 'How long?',
        isMultiSelect: false,
        options: [
          {
            id: 'opt-1h',
            label: 'Permit for 1 hour',
            isRecommended: true,
            actionPayload: { toolName: 'filesystem.cleanup', riskLevel: 'medium', suggestedDurationMinutes: 60 },
          },
          { id: 'opt-always', label: 'Permit always' },
        ],
        allowWriteIn: true,
        writeInPlaceholder: 'Type your own duration',
      },
    ],
    timeoutMs: 5000,
    allowDefer: true,
    ...overrides,
  };
}

function makeCoordinator(bridge?: InquiryLeaseBridge) {
  const timers: Array<() => void> = [];
  return {
    coordinator: new InteractiveInquiryCoordinator({
      leaseBridge: bridge ?? makeLeaseBridge(),
      now: () => new Date('2026-09-27T12:00:00.000Z'),
      setTimeoutFn: (callback: () => void) => {
        const handle = () => callback();
        timers.push(handle);
        return handle as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeoutFn: () => undefined,
    }),
    fireTimers: () => timers.forEach((t) => t()),
  };
}

describe('InteractiveInquiryCoordinator', () => {
  it('opens a valid inquiry and reports it as active', () => {
    const { coordinator } = makeCoordinator();
    const result = coordinator.open(makePrompt());

    expect(result.opened).toBe(true);
    expect(coordinator.isActive('inq-1')).toBe(true);
  });

  it('rejects opening the same inquiry twice (idempotent)', () => {
    const { coordinator } = makeCoordinator();
    coordinator.open(makePrompt());
    const second = coordinator.open(makePrompt());

    expect(second.opened).toBe(false);
    expect(second.reason).toContain('already active');
  });

  it('throws on invalid prompt shape', () => {
    const { coordinator } = makeCoordinator();
    expect(() => coordinator.open({ id: '' })).toThrow('Invalid inquiry prompt');
  });

  it('resolves a decision with selections and grants a lease', () => {
    const bridge = makeLeaseBridge();
    const { coordinator } = makeCoordinator(bridge);
    coordinator.open(makePrompt());

    const result = coordinator.resolveDecision({
      promptId: 'inq-1',
      selectedOptionIds: { 'q-duration': ['opt-1h'] },
      writeInTexts: {},
      subjectId: 'operator',
      workspaceId: 'ws-1',
      autonomyLevel: 'balanced',
      postureCeilingMinutes: 240,
    });

    expect(result.decision.status).toBe('resolved');
    expect(result.decision.answers[0].selectedOptionIds).toContain('opt-1h');
    expect(result.lease).not.toBeNull();
    expect(result.lease!.leaseId).toBeTruthy();
    expect(result.lease!.durationMinutes).toBe(60);
    expect(result.lease!.postureWarning).toBeNull();
    expect(coordinator.isActive('inq-1')).toBe(false);
  });

  it('rejects double-resolve (idempotent)', () => {
    const { coordinator } = makeCoordinator();
    coordinator.open(makePrompt());
    coordinator.resolveDecision({
      promptId: 'inq-1',
      selectedOptionIds: { 'q-duration': ['opt-1h'] },
      writeInTexts: {},
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'balanced',
      postureCeilingMinutes: null,
    });

    expect(() =>
      coordinator.resolveDecision({
        promptId: 'inq-1',
        selectedOptionIds: {},
        writeInTexts: {},
        subjectId: 'op',
        workspaceId: 'ws',
        autonomyLevel: 'balanced',
        postureCeilingMinutes: null,
      }),
    ).toThrow('already been resolved');
  });

  it('defers without granting a lease', () => {
    const { coordinator } = makeCoordinator();
    coordinator.open(makePrompt());

    const result = coordinator.deferDecision('inq-1');

    expect(result.decision.status).toBe('deferred');
    expect(result.lease).toBeNull();
    expect(coordinator.isActive('inq-1')).toBe(false);
  });

  it('cancels without granting a lease', () => {
    const { coordinator } = makeCoordinator();
    coordinator.open(makePrompt());

    const result = coordinator.cancelDecision('inq-1');

    expect(result.decision.status).toBe('cancelled');
    expect(result.lease).toBeNull();
  });

  it('times out the inquiry when the timer fires', () => {
    const { coordinator, fireTimers } = makeCoordinator();
    coordinator.open(makePrompt());

    fireTimers();

    expect(coordinator.isActive('inq-1')).toBe(false);
  });

  it('throws when resolving a non-active inquiry', () => {
    const { coordinator } = makeCoordinator();
    expect(() =>
      coordinator.resolveDecision({
        promptId: 'nonexistent',
        selectedOptionIds: {},
        writeInTexts: {},
        subjectId: 'op',
        workspaceId: 'ws',
        autonomyLevel: 'balanced',
        postureCeilingMinutes: null,
      }),
    ).toThrow('not active');
  });
});

describe('InquiryLeaseBridge', () => {
  it('grants a lease with the suggested duration from the option', () => {
    const bridge = makeLeaseBridge();
    const result = bridge.processDecision({
      decision: { promptId: 'p1', status: 'resolved', answers: [{ questionId: 'q', selectedOptionIds: ['o'], writeInText: undefined }] },
      option: {
        id: 'o',
        label: 'Permit for 2 hours',
        actionPayload: { toolName: 'shell.exec', riskLevel: 'high', suggestedDurationMinutes: 120 },
      },
      writeInText: null,
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'advanced',
      postureCeilingMinutes: 240,
    });

    expect(result.leaseId).toBeTruthy();
    expect(result.durationMinutes).toBe(120);
    expect(result.postureWarning).toBeNull();
  });

  it('parses write-in duration "30 min" (rule 21: operator decides)', () => {
    const bridge = makeLeaseBridge();
    const result = bridge.processDecision({
      decision: { promptId: 'p1', status: 'resolved', answers: [{ questionId: 'q', selectedOptionIds: [], writeInText: '30 min' }] },
      option: null,
      writeInText: '30 min',
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'balanced',
      postureCeilingMinutes: 240,
    });

    expect(result.durationMinutes).toBe(30);
    expect(result.leaseId).toBeTruthy();
  });

  it('parses write-in duration "meia hora"', () => {
    const bridge = makeLeaseBridge();
    const result = bridge.processDecision({
      decision: { promptId: 'p1', status: 'resolved', answers: [{ questionId: 'q', selectedOptionIds: [], writeInText: 'meia hora' }] },
      option: null,
      writeInText: 'meia hora',
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'balanced',
      postureCeilingMinutes: 240,
    });

    expect(result.durationMinutes).toBe(30);
  });

  it('parses write-in duration "2h"', () => {
    const bridge = makeLeaseBridge();
    const result = bridge.processDecision({
      decision: { promptId: 'p1', status: 'resolved', answers: [{ questionId: 'q', selectedOptionIds: [], writeInText: '2h' }] },
      option: null,
      writeInText: '2h',
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'balanced',
      postureCeilingMinutes: 240,
    });

    expect(result.durationMinutes).toBe(120);
  });

  it('parses write-in duration "1 day"', () => {
    const bridge = makeLeaseBridge();
    const result = bridge.processDecision({
      decision: { promptId: 'p1', status: 'resolved', answers: [{ questionId: 'q', selectedOptionIds: [], writeInText: '1 day' }] },
      option: null,
      writeInText: '1 day',
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'advanced',
      postureCeilingMinutes: 1440,
    });

    expect(result.durationMinutes).toBe(1440);
  });

  it('falls back to no lease when write-in is not a duration and option has no suggestion', () => {
    const bridge = makeLeaseBridge();
    const result = bridge.processDecision({
      decision: { promptId: 'p1', status: 'resolved', answers: [{ questionId: 'q', selectedOptionIds: [], writeInText: 'yes please' }] },
      option: null,
      writeInText: 'yes please',
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'balanced',
      postureCeilingMinutes: null,
    });

    expect(result.leaseId).toBeNull();
    expect(result.durationMinutes).toBeNull();
    expect(result.reason).toContain('one-shot');
  });

  it('warns (not blocks) when duration exceeds the posture ceiling (rule 21)', () => {
    const bridge = makeLeaseBridge();
    const result = bridge.processDecision({
      decision: { promptId: 'p1', status: 'resolved', answers: [{ questionId: 'q', selectedOptionIds: ['o'], writeInText: undefined }] },
      option: {
        id: 'o',
        label: 'Permit for 8 hours',
        actionPayload: { toolName: 'shell.exec', riskLevel: 'high', suggestedDurationMinutes: 480 },
      },
      writeInText: null,
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'advanced',
      postureCeilingMinutes: 60,
    });

    expect(result.durationMinutes).toBe(480);
    expect(result.leaseId).toBeTruthy();
    expect(result.postureWarning).toContain('exceeds');
    expect(result.postureWarning).toContain('60');
  });

  it('clamps duration in conservative level (safe mode)', () => {
    const bridge = makeLeaseBridge();
    const result = bridge.processDecision({
      decision: { promptId: 'p1', status: 'resolved', answers: [{ questionId: 'q', selectedOptionIds: ['o'], writeInText: undefined }] },
      option: {
        id: 'o',
        label: 'Permit for 4 hours',
        actionPayload: { toolName: 'shell.exec', riskLevel: 'high', suggestedDurationMinutes: 240 },
      },
      writeInText: null,
      subjectId: 'op',
      workspaceId: 'ws',
      autonomyLevel: 'conservative',
      postureCeilingMinutes: 60,
    });

    expect(result.durationMinutes).toBe(60);
    expect(result.postureWarning).toContain('Conservative');
    expect(result.postureWarning).toContain('clamped');
  });
});
