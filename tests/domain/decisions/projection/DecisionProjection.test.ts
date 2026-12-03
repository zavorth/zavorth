import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import type { ConversationId, OrgId, UserId } from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  DECISION_CONTRACT_VERSION,
  type DecisionOption,
  type DecisionRequest,
} from '../../../../src/contracts/decision/DecisionContract.js';
import {
  buildDecisionCard,
  projectDecisionForChannel,
  renderDecisionForSurface,
} from '../../../../src/domain/decisions/application/DecisionProjection.js';
import {
  PLAIN_SURFACE_PROFILE,
  TELEGRAM_SURFACE_PROFILE,
  WEB_SURFACE_PROFILE,
} from '../../../../src/domain/surface/application/surface-affordance/SurfaceProfiles.js';

function makeRequest(overrides: Partial<DecisionRequest> = {}): DecisionRequest {
  return {
    version: DECISION_CONTRACT_VERSION,
    id: 'dec-proj-1',
    orgId: 'org-acme' as OrgId,
    conversationId: 'conv-1' as ConversationId,
    correlationId: 'corr-proj-1',
    purpose: 'approval',
    optionSource: 'constrained',
    title: 'Run database migration',
    description: 'Applies migration 042 on staging database.',
    questions: [
      {
        id: 'q-1',
        question: 'Proceed with migration 042?',
        isMultiSelect: false,
        options: [
          { id: 'approve', label: 'Approve', style: 'success', isRecommended: true },
          { id: 'reject', label: 'Reject', style: 'danger' },
        ],
        allowWriteIn: true,
        writeInPlaceholder: 'Optional note',
      },
    ],
    defaultOptionId: 'reject',
    allowDefer: false,
    requestedBy: 'agent-db',
    approvers: { role: 'owner', people: ['alice' as UserId] },
    scope: 'once',
    riskLevel: 'high',
    ownerOnly: true,
    expiresAt: 9_999_999,
    revision: 1,
    priority: 5,
    execution: {
      required: true,
      idempotencyKey: 'decision:org-acme:dec-proj-1',
      executorRef: 'tool:db.migrate',
    },
    state: 'pending',
    answers: [],
    receipts: [],
    createdAt: 1_000,
    updatedAt: 1_000,
    ...overrides,
  };
}

describe('Phase 0 — Channel-agnostic DecisionProjection (4 surfaces)', () => {
  it('projects a single DecisionRequest coherently across Desktop/Web, Telegram, CLI, and Plain text', () => {
    const request = makeRequest();

    const web = renderDecisionForSurface(request, 'web');
    const telegram = renderDecisionForSurface(request, 'telegram');
    const cli = renderDecisionForSurface(request, 'cli');
    const plain = renderDecisionForSurface(request, 'plain');

    for (const surface of [web, telegram, cli, plain]) {
      expect(surface.card.id).toBe('dec-proj-1');
      expect(surface.card.title).toBe('Run database migration');
      expect(surface.card.textFallback).toContain('1. Approve (recommended) -> /decide dec-proj-1 q-1 approve');
      expect(surface.card.textFallback).toContain('2. Reject -> /decide dec-proj-1 q-1 reject');
      expect(surface.card.textFallback).toContain('Reply with text (Optional note).');
      expect(surface.card.textFallback).not.toContain('write-in <');
      expect(surface.rendered.text).toContain('Run database migration');
      expect(surface.rendered.text).toContain('/decide dec-proj-1 q-1 approve');
    }

    // Every surface receives the same declarative controls; the single
    // projection engine chooses native buttons versus slash-command text.
    expect(telegram.semanticCard.controls.some((c) => c.kind === 'choice_group')).toBe(true);
    expect(plain.semanticCard.controls.some((c) => c.kind === 'choice_group')).toBe(true);
    expect(plain.semanticCard.controls.some((c) => c.kind === 'command_hint')).toBe(false);
    expect(cli.semanticCard.controls.some((c) => c.kind === 'choice_group')).toBe(true);
    expect(telegram.projected.usedNativeButtons).toBe(true);
    expect(plain.projected.usedNativeButtons).toBe(false);
    expect(plain.projected.projection.find((p) => p.controlId === 'q-1')?.mode).toBe(
      'slash_commands',
    );
    expect(
      telegram.response.actions?.filter((a) => ['q-1:approve', 'q-1:reject'].includes(a.id)).length,
    ).toBe(2);
    expect(plain.response.actions?.some((a) => a.id === 'q-1:approve')).toBe(true);
    expect(web.response).toBe(web.projected.surfaceResponse);
    expect(plain.response).toBe(plain.projected.surfaceResponse);
  });

  it('caps interactive options to surface button budget while preserving all 50 options in textFallback', () => {
    const fiftyOptions: DecisionOption[] = Array.from({ length: 50 }, (_, idx) => ({
      id: `opt-${idx + 1}`,
      label: `Option ${idx + 1}`,
    }));
    const request = makeRequest({
      purpose: 'solution_picker',
      optionSource: 'authored',
      riskLevel: 'low',
      execution: undefined,
      questions: [
        {
          id: 'q-50',
          question: 'Pick one of 50 approaches',
          isMultiSelect: false,
          options: fiftyOptions,
          allowWriteIn: false,
        },
      ],
    });

    const telegramCard = buildDecisionCard(request, TELEGRAM_SURFACE_PROFILE);
    const webCard = buildDecisionCard(request, WEB_SURFACE_PROFILE);
    const plainCard = buildDecisionCard(request, PLAIN_SURFACE_PROFILE);

    expect(telegramCard.questions[0]?.options.length).toBeLessThanOrEqual(
      TELEGRAM_SURFACE_PROFILE.limits.maxButtons,
    );
    expect(telegramCard.textFallback).toContain('50. Option 50 -> /decide dec-proj-1 q-50 opt-50');
    expect(webCard.questions[0]?.options.length).toBeLessThanOrEqual(
      WEB_SURFACE_PROFILE.limits.maxButtons,
    );
    expect(webCard.textFallback).toContain('50. Option 50 -> /decide dec-proj-1 q-50 opt-50');
    expect(plainCard.textFallback).toContain('50. Option 50 -> /decide dec-proj-1 q-50 opt-50');
  });

  it('projects multiple questions with unique action IDs and callbackData even when option IDs collide', () => {
    const multiRequest = makeRequest({
      id: 'dec-multi-1',
      purpose: 'custom_config',
      optionSource: 'authored',
      riskLevel: 'low',
      execution: undefined,
      questions: [
        {
          id: 'q-cache',
          question: 'Enable Redis cache?',
          isMultiSelect: false,
          options: [
            { id: 'yes', label: 'Yes' },
            { id: 'no', label: 'No' },
          ],
          allowWriteIn: false,
        },
        {
          id: 'q-telemetry',
          question: 'Enable telemetry?',
          isMultiSelect: false,
          options: [
            { id: 'yes', label: 'Yes' },
            { id: 'no', label: 'No' },
          ],
          allowWriteIn: true,
          writeInPlaceholder: 'Reason',
        },
      ],
    });

    const telegram = renderDecisionForSurface(multiRequest, 'telegram');
    const choiceGroups = telegram.semanticCard.controls.filter((c) => c.kind === 'choice_group');
    expect(choiceGroups).toHaveLength(2);
    expect(choiceGroups.map((c) => c.id)).toEqual(['q-cache', 'q-telemetry']);

    const expectedActionIds = ['q-cache:yes', 'q-cache:no', 'q-telemetry:yes', 'q-telemetry:no'];
    const actions = (telegram.response.actions ?? []).filter((a) =>
      expectedActionIds.includes(a.id),
    );
    expect(actions).toHaveLength(4);
    const actionIds = actions.map((a) => a.id);
    const callbackDataList = actions.map((a) => a.callbackData);
    expect(new Set(actionIds).size).toBe(4);
    expect(new Set(callbackDataList).size).toBe(4);
    expect(actionIds).toEqual(expectedActionIds);
    expect(callbackDataList).toContain('decide:dec-multi-1:1:q-cache:yes');
    expect(callbackDataList).toContain('decide:dec-multi-1:1:q-telemetry:yes');
    expect(telegram.semanticCard.controls.some((c) => c.kind === 'code_entry')).toBe(true);
  });

  it('preserves rich blocks through the single projection engine and filters them on plain surfaces', () => {
    const evidenceBlock = {
      kind: 'list' as const,
      id: 'migration-evidence',
      title: 'Expected impact',
      items: ['42 rows updated'],
    };
    const request = makeRequest({ blocks: [evidenceBlock] });

    const web = renderDecisionForSurface(request, 'web');
    const plain = renderDecisionForSurface(request, 'plain');

    expect(web.response.blocks).toContainEqual(evidenceBlock);
    expect(plain.response.blocks).not.toContainEqual(evidenceBlock);
  });

  it('resolves the Desktop surface profile and renders through its declared web target', () => {
    const desktop = projectDecisionForChannel(makeRequest(), 'desktop');

    expect(desktop.profile.id).toBe('desktop');
    expect(desktop.profile.preset).toBe('rich-app');
    expect(desktop.rendered.target).toBe('web');
    expect(desktop.projected.profileId).toBe('desktop');
    expect(desktop.projected.usedNativeButtons).toBe(true);
    expect(desktop.response).toBe(desktop.projected.surfaceResponse);
  });

  it('derives an explicit natural-language stateLabel for uncertain without calling it approved', () => {
    const uncertainRequest = makeRequest({ state: 'uncertain' });
    const web = renderDecisionForSurface(uncertainRequest, 'web');
    expect(web.card.stateLabel.toLowerCase()).toContain('unconfirmed');
    expect(web.card.stateLabel.toLowerCase()).toContain('verify');
    expect(web.semanticCard.controls).toHaveLength(0);
  });

  it('contains zero channel-name branching in DecisionProjection.ts', () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, '..', '..', '..', '..', 'src/domain/decisions/application/DecisionProjection.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/['"](telegram|discord|slack|cli|plain|web)['"]/);
  });
});
