/**
 * HttpCanvasCodeRepairAdapter — panel-side ICanvasCodeRepairPort that POSTs
 * editor code-heal requests to the governed workspace route
 * (action: 'heal-code'). Mirrors the exact fetch/headers/response handling
 * of the panel's preview-code call path and NEVER throws: transport
 * failures, non-OK HTTP statuses and malformed payloads all map to a
 * { status: 'error', message } outcome so the runtime controller can
 * surface them through the standard heal-attempt channel.
 */

import type {
  CanvasCodeRepairOutcome,
  CanvasCodeRepairRequest,
  ICanvasCodeRepairPort,
} from '../../../../../../domain/surface/canvas/application/services/CanvasEditorCodeHealService.js';

interface CanvasHealCodeHttpResponse {
  ok?: boolean;
  result?: {
    status?: string;
    code?: string;
    message?: string;
  };
  error?: string;
}

export class HttpCanvasCodeRepairAdapter implements ICanvasCodeRepairPort {
  constructor(private readonly currentUser: string) {}

  public async repairCode(request: CanvasCodeRepairRequest): Promise<CanvasCodeRepairOutcome> {
    try {
      const response = await fetch('/api/web/canvas/workspace', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'heal-code',
          code: request.sourceCode,
          language: request.languageToken,
          error: request.error,
          consoleTail: request.consoleTail,
          outputLanguage: request.outputLanguage,
          requestedBy: this.currentUser,
        }),
      });
      const payload = (await response.json()) as CanvasHealCodeHttpResponse;
      if (!response.ok || payload.ok !== true) {
        return {
          status: 'error',
          message:
            payload.error || payload.result?.message || 'Canvas code repair request failed.',
        };
      }
      if (payload.result?.status === 'healed' && typeof payload.result.code === 'string') {
        return { status: 'ready', code: payload.result.code };
      }
      return {
        status: 'error',
        message:
          payload.result?.message || 'Canvas code repair did not produce healed code.',
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
