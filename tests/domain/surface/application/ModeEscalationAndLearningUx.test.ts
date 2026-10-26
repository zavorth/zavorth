import { buildModeEscalationPendingCard } from '../../../../src/domain/surface/application/ModeEscalationPresentation.js';
import {
  buildPermissionApprovalCardSpec,
  permissionApprovalCardEngine,
} from '../../../../src/domain/governance/infrastructure/approvals/PermissionApprovalCardSpec.js';
import {
  buildSelfmodApprovalCardSpec,
  selfmodNoRegistryNote,
} from '../../../../src/domain/governance/infrastructure/self-modification/SelfmodApprovalCardSpec';
import { ApprovalCardEngine } from '../../../../src/domain/surface/application/approval-card/index.js';
import { SharedSurfaceLearningCommandPack } from '../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceLearningCommandPack.js';
import {
  isAffordanceEnabled,
  resolveSurfaceProfileForChannel,
} from '../../../../src/domain/surface/application/surface-affordance/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('Mode escalate card + /learning ordinal UX', () => {
  it('builds mode escalate card with buttons on telegram', () => {
    const profile = resolveSurfaceProfileForChannel('telegram');
    expect(isAffordanceEnabled(profile, 'inline_buttons')).toBe(true);

    const card = buildModeEscalationPendingCard({
      channel: 'telegram',
      request: {
        id: 'mode-req-long-uuid-should-not-be-primary',
        summary: 'Need builder mode for diffs',
        recommendedScope: 'once',
        fallback: 'Stay in chat mode',
        reasons: ['code edit requested'],
        requiredMode: asPartial({ id: 'builder' }),
        effectiveMode: asPartial({ id: 'chat' }),
      },
    });

    expect(card.usedNativeButtons).toBe(true);
    expect(card.surfaceResponse.actions.length).toBeGreaterThanOrEqual(3);
    expect(card.surfaceResponse.actions.some((a) => a.command === '/mode approve once')).toBe(true);
    expect(card.surfaceResponse.actions.some((a) => a.command === '/mode reject')).toBe(true);
    expect(card.text).toMatch(/Mode escalation/i);
    expect(card.text).not.toMatch(/mode-req-long-uuid-should-not-be-primary/);
  });

  it('mode escalate card has no buttons on cli', () => {
    const card = buildModeEscalationPendingCard({
      channel: 'cli',
      request: {
        id: 'req-1',
        summary: 'Need operator mode',
        recommendedScope: 'session',
        fallback: 'Stay light',
        reasons: ['remote mesh'],
        requiredMode: asPartial({ id: 'operator' }),
        effectiveMode: asPartial({ id: 'chat' }),
      },
    });
    expect(card.usedNativeButtons).toBe(false);
    expect(card.surfaceResponse.actions).toHaveLength(0);
    expect(card.text).toMatch(/\/mode approve/);
  });

  it('/learning list is numbered and actions accept ordinal 1', async () => {
    const replies: string[] = [];
    const ctx = asPartial({
      platform: 'telegram',
      userId: 'u1',
      reply: async (text: string) => {
        replies.push(String(text || ''));
      },
    });

    const candidates = [
      {
        candidateId: 'cand-aaaaaaaa-bbbb',
        title: 'First candidate',
        kind: 'procedure',
        score: 0.9,
        reviewState: 'pending',
        lifecycle: 'draft',
        summary: 'Do the thing',
      },
      {
        candidateId: 'cand-cccccccc-dddd',
        title: 'Second candidate',
        kind: 'skill',
        score: 0.7,
        reviewState: 'pending',
        lifecycle: 'draft',
        summary: 'Other thing',
      },
    ];

    const pack = new SharedSurfaceLearningCommandPack({
      learningPlaneService: asPartial({
        buildSnapshot: () => ({
          narrative: {
            headline: 'Learning plane home',
            operatorSummary: 'Review candidates before promote.',
          },
          summary: {
            total: 2,
            pending: 2,
            approved: 0,
            promoted: 0,
            published: 0,
            quarantined: 0,
          },
          candidates,
        }),
        executeAction: async (input: { candidateId: string; actionId: string }) => ({
          summary: `Executed ${input.actionId}`,
          status: 'ok',
          candidateId: input.candidateId,
          actionId: input.actionId,
          details: [],
          silentInstallBlocked: false,
          skillCandidateId: null,
        }),
      }),
    });

    await pack.maybeHandle(ctx, '/learning', 'list');
    expect(replies[0]).toMatch(/^1\./m);
    expect(replies[0]).toMatch(/^2\./m);
    expect(replies[0]).toMatch(/\/learning approve 1/);
    expect(replies[0]).not.toMatch(/cand-aaaaaaaa-bbbb/);

    replies.length = 0;
    await pack.maybeHandle(ctx, '/learning', 'approve 1');
    expect(replies[0]).toMatch(/Executed approve/);
    expect(replies[0]).toMatch(/cand-aaa|Candidate:/i);

    replies.length = 0;
    await pack.maybeHandle(ctx, '/learning', 'promote');
    expect(replies[0]).toMatch(/Use \/learning approve 1|promote 1/i);
  });
});

describe('Perm / selfmod proposal-time approval cards', () => {
  it('permission opener has Approve/Reject buttons on telegram and ordinal slash', async () => {
    const profile = resolveSurfaceProfileForChannel('telegram');
    expect(isAffordanceEnabled(profile, 'inline_buttons')).toBe(true);

    const card = await permissionApprovalCardEngine.render(
      buildPermissionApprovalCardSpec({
        channel: 'telegram',
        ordinal: 1,
        permission: {
          permission_id: 'perm-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
          executor: 'shell',
          kind: 'run',
          reason: 'Run a sensitive command',
          status: 'pending',
          scope: 'once',
          workspace: null,
          requested_value: 'rm -rf /tmp/x',
          resolved_value: null,
        },
      }),
    );

    expect(card.usedNativeButtons).toBe(true);
    expect(card.surfaceResponse.actions.some((a) => a.label?.includes('Approve'))).toBe(true);
    expect(card.surfaceResponse.actions.some((a) => a.label?.includes('Reject'))).toBe(true);
    expect(card.surfaceResponse.actions.some((a) => a.callbackData === '/perm approve 1')).toBe(true);
    expect(card.surfaceResponse.actions.some((a) => a.command === '/perm approve 1')).toBe(true);
    expect(card.text).toMatch(/\/perm approve 1/);
    expect(card.text).not.toMatch(/perm-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/);
    expect(card.text).not.toMatch(/type\s+Approve/i);
  });

  it('permission opener falls back to slash-only on cli (no free-text Approve)', async () => {
    const card = await permissionApprovalCardEngine.render(
      buildPermissionApprovalCardSpec({
        channel: 'cli',
        ordinal: 1,
        permission: {
          permission_id: 'perm-cli-1',
          executor: 'fs',
          kind: 'write',
          reason: 'Write file',
          status: 'pending',
          scope: 'once',
          workspace: 'ws',
          requested_value: null,
          resolved_value: null,
        },
      }),
    );
    expect(card.usedNativeButtons).toBe(false);
    expect(card.surfaceResponse.actions).toHaveLength(0);
    expect(card.text).toMatch(/\/perm approve 1/);
    expect(card.text).toMatch(/\/perm reject 1/);
    expect(card.text).not.toMatch(/type\s+Approve/i);
  });

  it('permission opener offers the policy scope choices as separate buttons', async () => {
    const card = await permissionApprovalCardEngine.render(
      buildPermissionApprovalCardSpec({
        channel: 'telegram',
        ordinal: 1,
        permission: {
          permission_id: 'perm-scope-1',
          executor: 'shell',
          kind: 'run',
          reason: 'Run a sensitive command',
          status: 'pending',
          scope: 'once',
          workspace: null,
          requested_value: null,
          resolved_value: null,
        },
      }),
    );

    expect(card.usedNativeButtons).toBe(true);
    const commands = card.surfaceResponse.actions?.map((action) => action.command) ?? [];
    expect(commands).toEqual([
      '/perm approve 1',
      '/perm approve 1 session',
      '/perm approve 1 persistent',
      '/perm reject 1',
    ]);
    expect(card.surfaceResponse.metadata).toEqual(expect.objectContaining({ scopeContext: 'standard' }));
  });

  it('selfmod card spec stays null without a central approval registry', () => {
    const spec = buildSelfmodApprovalCardSpec({
      reason: 'Patch readiness honesty copy',
      success: true,
      approvalId: null,
      mode: 'file',
      previewId: '123e4567-e89b-12d3-a456-426614174000',
      channel: 'telegram',
    });

    expect(spec).toBeNull();
    // Registry-less surfaces answer with the honest note instead of dead commands.
    expect(selfmodNoRegistryNote()).toMatch(/no central approval registry/i);
  });

  it('selfmod proposal opener routes the decision through /approve with a central approval id', async () => {
    const approvalId = 'perm-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const spec = buildSelfmodApprovalCardSpec({
      reason: 'Patch readiness honesty copy',
      success: true,
      approvalId,
      mode: 'file',
      previewId: '123e4567-e89b-12d3-a456-426614174000',
      channel: 'telegram',
    });

    expect(spec).not.toBeNull();
    const card = await new ApprovalCardEngine().render(spec as NonNullable<typeof spec>);

    expect(card.usedNativeButtons).toBe(true);
    const actions = card.surfaceResponse.actions || [];
    const approve = actions.find((a) => a.label?.includes('Approve'));
    const reject = actions.find((a) => a.label?.includes('Reject'));
    // Human path is the ordinal; the permission id lives in metadata only.
    expect(approve?.callbackData).toBe('/approve 1');
    expect(approve?.command).toBe('/approve 1');
    expect(reject?.callbackData).toBe('/reject 1');
    expect(card.text).not.toMatch(/\/selfmod apply/);
    expect(card.surfaceResponse.metadata).toEqual(
      expect.objectContaining({
        permissionId: approvalId,
        previewId: '123e4567-e89b-12d3-a456-426614174000',
      }),
    );
  });

  it('selfmod proposal fallback on cli points at /approve when a central approval exists', async () => {
    const spec = buildSelfmodApprovalCardSpec({
      reason: 'Goal preview',
      success: true,
      approvalId: 'perm-cli-approval-1',
      mode: 'goal',
      previewId: 'preview-abc-123456',
      changeCount: 3,
      channel: 'cli',
    });

    expect(spec).not.toBeNull();
    const card = await new ApprovalCardEngine().render(spec as NonNullable<typeof spec>);

    expect(card.usedNativeButtons).toBe(false);
    expect(card.surfaceResponse.actions).toHaveLength(0);
    expect(card.text).toMatch(/\/approve 1/);
    expect(card.text).toMatch(/\/reject 1/);
    expect(card.text).not.toMatch(/type\s+Approve/i);
  });
});
