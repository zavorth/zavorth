import type { CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';
import type { CanvasShareLinkService } from '../../../../src/domain/surface/design/CanvasShareLinkService.js';
import type { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import { CanvasStudioShareService } from '../../../../src/domain/surface/studio/CanvasStudioShareService.js';

describe('CanvasStudioShareService', () => {
  const now = new Date('2026-10-23T12:00:00.000Z');

  function createService() {
    const calls: Array<{ ttlMs: number | undefined; createdBy: string | undefined }> = [];
    const session = {
      sessionId: 'canvas:studio-share',
      metadata: { studioSpaceId: 'space:studio-space-1' },
      attempts: [{ id: 'revision:1' }],
    } as unknown as CanvasSessionSnapshot;
    const service = new CanvasStudioShareService({
      sessions: { list: () => [session] } as Pick<CanvasSessionService, 'list'>,
      links: {
        async createShareLink(input) {
          calls.push({ ttlMs: input.ttlMs, createdBy: input.createdBy });
          return {
            token: 'zvsh_test-token',
            sessionId: input.sessionId,
            attemptId: input.attemptId ?? 'revision:1',
            permission: input.permission ?? 'view',
            shareableUrl: 'https://local.test/share/zvsh_test-token',
            createdBy: input.createdBy ?? 'user-1',
            createdAt: now.toISOString(),
            expiresAt: new Date(now.getTime() + (input.ttlMs ?? 0)).toISOString(),
            revoked: false,
            accessCount: 0,
          };
        },
        getShareLink() { return null; },
        revokeShareLink() { return false; },
      } as Pick<CanvasShareLinkService, 'createShareLink' | 'getShareLink' | 'revokeShareLink'>,
      authorize: async () => undefined,
      now: () => now,
    });
    return { service, calls };
  }

  const baseRequest = {
    resource: {
      kind: 'preview' as const,
      spaceId: 'space:studio-space-1',
      itemId: 'design:canvas:studio-share',
      revisionId: 'revision:1',
      previewId: 'preview:revision:1',
    },
    permission: 'view' as const,
    audience: { kind: 'link' as const },
    createdBy: { kind: 'user' as const, actorId: 'user-1' },
  };

  it('applies the 30 minute default when no expiration was requested', async () => {
    const { service, calls } = createService();

    const result = await service.create(baseRequest);

    expect(calls[0]?.ttlMs).toBe(30 * 60 * 1000);
    expect(result.record.expiresAt).toBe(new Date(now.getTime() + 30 * 60 * 1000).toISOString());
  });

  it('rejects permanent and past-dated requests at the contract boundary', async () => {
    const { service } = createService();

    await expect(service.create({ ...baseRequest, expiresAt: null } as never)).rejects.toThrow();
    await expect(service.create({ ...baseRequest, expiresAt: '2026-10-23T11:59:59.000Z' })).rejects.toThrow('future date');
  });

  it('preserves a requested future expiration', async () => {
    const { service, calls } = createService();
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();

    const result = await service.create({ ...baseRequest, expiresAt });

    expect(calls[0]?.ttlMs).toBe(5 * 60 * 1000);
    expect(result.record.expiresAt).toBe(expiresAt);
  });
});
