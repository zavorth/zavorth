/**
 * CanvasRouteHandler — Marco G5: gateway-isolated HTTP route factory for
 * POST /api/canvas/generate. Any server (Next.js, Express, Fastify,
 * AI-Gateway) mounts it as a one-liner.
 *
 * Status mapping:
 * - 400: malformed body / missing prompt
 * - 200: successful generation AND partial-salvage recoveries
 * - 500/503: TOTAL generation failure (emergency fallback document rides
 *   in the payload so the Studio renders a degradation notice)
 */

import type { CanvasEngine } from '../composition/CanvasEngineFactory.js';
import { createCanvasEngine, type CanvasEngineFactoryOptions } from '../composition/CanvasEngineFactory.js';
import { CanvasGenerateEndpoint } from './CanvasGenerateEndpoint.js';

export type CanvasEmergencyStatus = 500 | 503;

export type CanvasRouteHandlerOptions =
  | { engine: CanvasEngine; emergencyStatus?: CanvasEmergencyStatus }
  | { engineOptions: CanvasEngineFactoryOptions; emergencyStatus?: CanvasEmergencyStatus };

export interface CanvasRouteRequest {
  method?: string;
  path?: string;
  body?: unknown;
}

export interface CanvasRouteResponse {
  status: 200 | 400 | 405 | CanvasEmergencyStatus;
  body: Record<string, unknown>;
}

export const CANVAS_GENERATE_PATH = '/api/canvas/generate';

export class CanvasRouteHandler {
  private readonly endpoint: CanvasGenerateEndpoint;
  private readonly emergencyStatus: CanvasEmergencyStatus;

  constructor(options: CanvasRouteHandlerOptions) {
    const engine = 'engine' in options ? options.engine : createCanvasEngine(options.engineOptions);
    this.endpoint = new CanvasGenerateEndpoint({ service: engine.service });
    this.emergencyStatus = options.emergencyStatus ?? 500;
  }

  public async handleGenerate(body: unknown): Promise<CanvasRouteResponse> {
    const response = await this.endpoint.handle(body);
    if (response.status === 200 && response.body.ok === false) {
      return { status: this.emergencyStatus, body: response.body };
    }
    return response;
  }

  public async dispatch(request: CanvasRouteRequest): Promise<CanvasRouteResponse | null> {
    const method = (request.method ?? 'POST').toUpperCase();
    const path = request.path ?? CANVAS_GENERATE_PATH;
    if (path !== CANVAS_GENERATE_PATH) {
      return null;
    }
    if (method !== 'POST') {
      return { status: 405, body: { error: `Method ${method} not allowed for ${CANVAS_GENERATE_PATH}.` } };
    }
    return this.handleGenerate(request.body);
  }
}

export function createCanvasRouteHandler(options: CanvasRouteHandlerOptions): CanvasRouteHandler {
  return new CanvasRouteHandler(options);
}
