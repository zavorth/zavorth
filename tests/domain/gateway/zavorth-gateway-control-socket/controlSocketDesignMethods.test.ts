/**
 * The design family of control-socket methods - the export chain's live
 * doors. `design.formats` answers the registry's format list so a surface
 * renders its menu from the chain's truth; the guard paths prove the
 * fail-closed contract every design method shares: a missing dep answers
 * with a typed error, never a crash.
 */

import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import { GATEWAY_CONTROL_SOCKET_METHODS } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketProtocol.js';

interface SentError {
  code: string;
  message: string;
}

function buildHarness(deps: Record<string, unknown>) {
  const responses: Array<{ requestId: string | null; payload: Record<string, unknown> }> = [];
  const errors: Array<{ requestId: string | null } & SentError> = [];

  return {
    errors,
    responses,
    async handle(method: string, params: Record<string, unknown> = {}): Promise<void> {
      await handleGatewayControlSocketMessage({
        rawMessage: JSON.stringify({ id: 'req-1', method, params }),
        state: { sessionId: 'session-1' } as never,
        deps: deps as never,
        activateSession: async () => {},
        sendResponse: (requestId, payload) => {
          responses.push({ requestId, payload });
        },
        sendError: (requestId, code, message) => {
          errors.push({ requestId, code, message });
        },
      });
    },
  };
}

describe('the design socket methods', () => {
  it('declare design.formats beside its export and connection siblings', () => {
    expect(GATEWAY_CONTROL_SOCKET_METHODS).toContain('design.formats');
    expect(GATEWAY_CONTROL_SOCKET_METHODS).toContain('design.export');
    expect(GATEWAY_CONTROL_SOCKET_METHODS).toContain('design.connections');
  });

  it('answer the live format list from the registry dep', async () => {
    const formats = [{ format: 'pdf', label: 'PDF document', description: 'Paginated document.' }];
    const harness = buildHarness({ listDesignExportFormats: async () => ({ formats }) });

    await harness.handle('design.formats');

    expect(harness.errors).toEqual([]);
    expect(harness.responses).toHaveLength(1);
    expect(harness.responses[0].requestId).toBe('req-1');
    expect(harness.responses[0].payload).toEqual({ formats });
  });

  it('refuse design.formats with a typed error when the dep is absent', async () => {
    const harness = buildHarness({});

    await harness.handle('design.formats');

    expect(harness.responses).toEqual([]);
    expect(harness.errors).toHaveLength(1);
    expect(harness.errors[0].code).toBe('design_formats_unavailable');
  });
});
