import { ZavorthIdProtocolService } from '../../../src/domain/security/application/ZavorthIdProtocolService.js';
import { LocalProxyCaptureService } from '../../../src/domain/observability/application/LocalProxyCaptureService.js';
import { AcpBackendFailoverRouter } from '../../../src/domain/channels/application/AcpBackendFailoverRouter.js';
import { SemanticApprovalClassifier } from '../../../src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.js';

describe('Wave 7 — Zavorth-ID Protocol, Proxy Capture & ACP Backend Failover', () => {
  test('ZavorthIdProtocolService signs, verifies, enforces single-use & revocation, and registers trusted peers', () => {
    let clock = 1_000_000;
    const protocol = new ZavorthIdProtocolService({
      instanceId: 'zv-main-node',
      secretKey: 'super-secret-hmac-key',
      nowMs: () => clock,
    });

    const invite = protocol.createInvite({
      targetLabel: 'Worker Laptop',
      scopes: ['session:read', 'tools:run'],
      ttlMs: 60_000,
      singleUse: true,
    });

    const firstVerify = protocol.verifyAndConsumeInvite(invite, {
      instanceId: 'zv-laptop-1',
      displayName: 'Laptop',
    });
    expect(firstVerify.valid).toBe(true);
    expect(protocol.isPeerAllowed('zv-laptop-1')).toBe(true);

    // Single-use replay is rejected.
    const replay = protocol.verifyAndConsumeInvite(invite);
    expect(replay.valid).toBe(false);
    expect(replay.reason).toBe('invite-already-consumed');

    // Tampered signature is rejected.
    const multiInvite = protocol.createInvite({ targetLabel: 'Cluster', singleUse: false });
    const tampered = { ...multiInvite, scopes: ['admin:all'] };
    const tamperedResult = protocol.verifyAndConsumeInvite(tampered);
    expect(tamperedResult.valid).toBe(false);
    expect(tamperedResult.reason).toBe('invalid-signature');

    // Revoked invite is rejected.
    protocol.revokeInvite(multiInvite.inviteId);
    expect(protocol.verifyAndConsumeInvite(multiInvite).reason).toBe('invite-revoked');

    // Expired invite is rejected.
    const expInvite = protocol.createInvite({ targetLabel: 'Temp', ttlMs: 10_000 });
    clock += 20_000;
    expect(protocol.verifyAndConsumeInvite(expInvite).reason).toBe('invite-expired');
  });

  test('LocalProxyCaptureService records HTTP/TLS exchanges while redacting URLs and sensitive headers', () => {
    const capture = new LocalProxyCaptureService({ maxEntries: 50 });
    const recorded = capture.recordExchange({
      method: 'post',
      url: 'https://user:pass@api.partner.dev/v1/runs?api_key=secret-123&mode=live',
      statusCode: 200,
      durationMs: 42,
      requestHeaders: {
        Authorization: 'Bearer live-token-999',
        'Content-Type': 'application/json',
      },
      responseHeaders: {
        'Set-Cookie': 'sid=xyz',
        'X-Request-Id': 'req-42',
      },
      sourceAgentId: 'agent-1',
    });

    expect(recorded.method).toBe('POST');
    expect(recorded.host).toBe('api.partner.dev');
    expect(recorded.redactedUrl).not.toContain('pass');
    expect(recorded.redactedUrl).not.toContain('secret-123');
    expect(recorded.requestHeaders.Authorization).toBe('[REDACTED]');
    expect(recorded.requestHeaders['Content-Type']).toBe('application/json');
    expect(recorded.responseHeaders['Set-Cookie']).toBe('[REDACTED]');
    expect(recorded.responseHeaders['X-Request-Id']).toBe('req-42');

    expect(capture.query({ host: 'partner.dev' })).toHaveLength(1);
  });

  test('AcpBackendFailoverRouter fails over across ACP transports and classifies approval decisions semantically', async () => {
    const classifier = new SemanticApprovalClassifier({
      complete: async () =>
        JSON.stringify({
          intent: 'APPROVE',
          confidence: 0.96,
          reasoning: 'User explicitly approved running once.',
          scope: 'once',
        }),
    });
    const router = new AcpBackendFailoverRouter({ approvalClassifier: classifier });

    const visited: string[] = [];
    const outcome = await router.executeWithBackendFailover(
      [
        { backendId: 'acp-local', transport: 'stdio', priority: 1 },
        { backendId: 'acp-docker', transport: 'docker', priority: 2 },
      ],
      async (backend) => {
        visited.push(backend.backendId);
        if (backend.backendId === 'acp-local') {
          throw Object.assign(new Error('Connection timed out'), { status: 504 });
        }
        return { sessionReady: true };
      },
    );

    expect(outcome.ok).toBe(true);
    expect(outcome.activeBackendId).toBe('acp-docker');
    expect(visited).toEqual(['acp-local', 'acp-docker']);

    const decision = await router.classifyAcpApprovalDecision({
      text: 'Yes, go ahead just this once',
      approvalId: 'apr-1',
      approvalTitle: 'Run migration',
    });
    expect(decision.intent).toBe('APPROVE');
    expect(decision.confidence).toBeGreaterThan(0.9);
  });
});
