/**
 * Live wiring: routes owned by WebAppRouteRuntime must be reachable through
 * WebAppRuntimeRouteService.handleRequest (the composition entrypoint).
 *
 * The desktop calls GET /api/marketplace/toolsets; before the delegation was
 * wired, that route existed only in the unmounted runtime handler, so the
 * live service returned false and the caller saw a 404.
 */

import * as http from 'http';
import { describe, expect, it, jest } from '@jest/globals';
import {
  WebAppRuntimeRouteService,
  type WebAppRuntimeRouteDeps,
} from '../../../../../src/domain/surface/presentation/web-app/WebAppRuntimeRouteService.js';
import { getChannelPairingService } from '../../../../../src/domain/channels/infrastructure/security/ZavorthChannelPairingService.js';

function minimalDeps(writeJson: ReturnType<typeof jest.fn>, body: unknown = {}): WebAppRuntimeRouteDeps {
  return {
    readJsonBody: async () => body,
    writeJson,
  } as unknown as WebAppRuntimeRouteDeps;
}

describe('WebAppRuntimeRouteService runtime delegation', () => {
  it('serves GET /api/marketplace/toolsets through the live entrypoint', async () => {
    const routeService = new WebAppRuntimeRouteService();
    const writeJson = jest.fn();
    const req = { method: 'GET' } as http.IncomingMessage;
    const res = {} as http.ServerResponse;
    const url = new URL('http://localhost/api/marketplace/toolsets');

    const handled = await routeService.handleRequest(req, res, url, '/api/marketplace/toolsets', minimalDeps(writeJson));

    expect(handled).toBe(true);
    expect(writeJson).toHaveBeenCalledTimes(1);
    const [, body, status] = writeJson.mock.calls[0] as [unknown, { ok: boolean; toolsets: Array<{ id: string }> }, number];
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.toolsets.some((toolset) => toolset.id === 'web')).toBe(true);
  });

  it('serves GET /api/marketplace/skills with the entries alias', async () => {
    const routeService = new WebAppRuntimeRouteService();
    const writeJson = jest.fn();
    const req = { method: 'GET' } as http.IncomingMessage;
    const res = {} as http.ServerResponse;

    const handled = await routeService.handleRequest(
      req,
      res,
      new URL('http://localhost/api/marketplace/skills'),
      '/api/marketplace/skills',
      minimalDeps(writeJson),
    );

    expect(handled).toBe(true);
    expect(writeJson).toHaveBeenCalledTimes(1);
    const [, body, status] = writeJson.mock.calls[0] as [
      unknown,
      { ok: boolean; total: number; skills: unknown[]; entries: unknown[] },
      number,
    ];
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.total).toBe(body.skills.length);
    // `entries` is a contract alias of the very same skills array.
    expect(body.entries).toBe(body.skills);
  });

  it('serves GET /api/approval-action-cards with the flat cards key', async () => {
    const routeService = new WebAppRuntimeRouteService();
    const writeJson = jest.fn();
    const req = { method: 'GET' } as http.IncomingMessage;
    const res = {} as http.ServerResponse;

    const handled = await routeService.handleRequest(
      req,
      res,
      new URL('http://localhost/api/approval-action-cards'),
      '/api/approval-action-cards',
      minimalDeps(writeJson),
    );

    expect(handled).toBe(true);
    expect(writeJson).toHaveBeenCalledTimes(1);
    const [, body, status] = writeJson.mock.calls[0] as [
      unknown,
      { ok: boolean; cards: unknown[]; approvalActionCardsUx: { cards: unknown[] } },
      number,
    ];
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    // Flat alias for the desktop panel; the projection stays intact.
    expect(Array.isArray(body.cards)).toBe(true);
    expect(body.cards).toBe(body.approvalActionCardsUx.cards);
  });

  it('decides a channel pairing request through the request-scoped route', async () => {
    const routeService = new WebAppRuntimeRouteService();
    const pairing = getChannelPairingService();
    const challenge = pairing.issuePairingChallenge(60_000);
    const pending = pairing.submitPairingRequest({
      channelId: 'telegram',
      userId: 'pairing-contract-user',
      senderLabel: '@pairing-contract-user',
      code: challenge.code,
    });
    expect(pending).not.toBeNull();

    const requestPath = `/api/channels/pairing/requests/${encodeURIComponent(pending!.id)}/decision`;
    const writeJson = jest.fn();
    const handled = await routeService.handleRequest(
      { method: 'POST' } as http.IncomingMessage,
      {} as http.ServerResponse,
      new URL(`http://localhost${requestPath}`),
      requestPath,
      minimalDeps(writeJson, { requestId: pending!.id, decision: 'rejected' }),
    );

    expect(handled).toBe(true);
    const [, body, status] = writeJson.mock.calls[0] as [
      unknown,
      { ok: boolean; request: { id: string; status: string } },
      number,
    ];
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.request.id).toBe(pending!.id);
    expect(body.request.status).toBe('rejected');
  });

  it('rejects a pairing decision that contradicts the request path', async () => {
    const routeService = new WebAppRuntimeRouteService();
    const requestPath = '/api/channels/pairing/requests/pair-unknown/decision';

    const mismatchWriteJson = jest.fn();
    const handledMismatch = await routeService.handleRequest(
      { method: 'POST' } as http.IncomingMessage,
      {} as http.ServerResponse,
      new URL(`http://localhost${requestPath}`),
      requestPath,
      minimalDeps(mismatchWriteJson, { requestId: 'pair-other', decision: 'approved' }),
    );
    expect(handledMismatch).toBe(true);
    const [, mismatchBody, mismatchStatus] = mismatchWriteJson.mock.calls[0] as [
      unknown,
      { ok: boolean },
      number,
    ];
    expect(mismatchStatus).toBe(400);
    expect(mismatchBody.ok).toBe(false);

    const missingWriteJson = jest.fn();
    const handledMissing = await routeService.handleRequest(
      { method: 'POST' } as http.IncomingMessage,
      {} as http.ServerResponse,
      new URL(`http://localhost${requestPath}`),
      requestPath,
      minimalDeps(missingWriteJson, { decision: 'approved' }),
    );
    expect(handledMissing).toBe(true);
    const [, missingBody, missingStatus] = missingWriteJson.mock.calls[0] as [
      unknown,
      { ok: boolean },
      number,
    ];
    expect(missingStatus).toBe(404);
    expect(missingBody.ok).toBe(false);
  });

  it('still falls through (false) for routes nobody owns', async () => {
    const routeService = new WebAppRuntimeRouteService();
    const writeJson = jest.fn();
    const req = { method: 'GET' } as http.IncomingMessage;
    const res = {} as http.ServerResponse;
    const url = new URL('http://localhost/api/route-that-does-not-exist');

    const handled = await routeService.handleRequest(
      req,
      res,
      url,
      '/api/route-that-does-not-exist',
      minimalDeps(writeJson),
    );

    expect(handled).toBe(false);
  });
});
