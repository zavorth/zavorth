import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { POST } from '../route';
import { SessionPersistenceService } from '../../../../../../shared/infrastructure/storage/SessionPersistenceService.js';
import {
  bindSessionForkRuntime,
  type SessionForkOptions,
  type SessionForkPort,
} from '../../../../../../shared/infrastructure/storage/SessionForkRuntime.js';

jest.mock('@/lib/api/requireManagementAuth', () => ({
  requireStrictManagementAuth: jest.fn(async () => null),
}));

function owner(): SessionForkPort {
  return {
    forkFromTurn: jest.fn(() => ({
      ok: false,
      newSessionId: '',
      parentSessionId: '',
      retainedTurns: 0,
      title: '',
      forkedAt: '',
      surface: 'gateway',
      error: 'not used',
      reason: 'not-found' as const,
    })),
    forkWholeSession: jest.fn((sourceSessionId: string, options: SessionForkOptions = {}) => {
      const branch = SessionPersistenceService.createSession({
        id: `ses_gateway_${sourceSessionId}`,
        parentId: sourceSessionId,
        title: options.title ?? 'Gateway branch',
      });
      return {
        ok: true,
        newSessionId: branch.id,
        parentSessionId: sourceSessionId,
        retainedTurns: 0,
        title: branch.title,
        forkedAt: branch.timeCreated,
        surface: options.surface ?? 'gateway',
      };
    }),
  };
}

function forkRequest(sessionId: string): Request {
  return new Request(`http://localhost/api/sessions/${sessionId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'fork', title: 'Gateway branch' }),
  });
}

describe('session fork gateway route', () => {
  beforeEach(() => {
    SessionPersistenceService.resetForTesting();
  });

  it('returns 503 when the process has no fork owner', async () => {
    const parent = SessionPersistenceService.createSession({ title: 'Gateway parent' });

    const response = await POST(
      forkRequest(parent.id),
      { params: Promise.resolve({ sessionId: parent.id }) },
    );

    expect(response.status).toBe(503);
  });

  it('routes a fork through the bound owner with the gateway surface', async () => {
    const forkOwner = owner();
    bindSessionForkRuntime(forkOwner);
    const parent = SessionPersistenceService.createSession({ title: 'Gateway parent' });

    const response = await POST(
      forkRequest(parent.id),
      { params: Promise.resolve({ sessionId: parent.id }) },
    );

    expect(response.status).toBe(200);
    expect(forkOwner.forkWholeSession).toHaveBeenCalledWith(parent.id, {
      title: 'Gateway branch',
      surface: 'gateway',
    });
  });
});
