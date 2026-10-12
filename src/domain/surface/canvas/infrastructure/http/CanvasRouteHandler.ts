/**
 * CanvasRouteHandler — Marco G5: canonical HTTP route factory for the
 * Z-Canvas generation endpoint, isolated from any gateway. Any server
 * (Next.js, Express, Fastify, the AI-Gateway) mounts it as a one-liner:
 *
 *   const handler = createCanvasRouteHandler({ engineOptions: { client } });
 *   app.post('/api/canvas/generate', async (req, res) => {
 *     const response = await handler.handle(req.body);
 *     res.status(response.status).json(response.body);
 *   });
 *   // or, transport-agnostically:
 *   const response = await handler.dispatch({ method: 'POST', path: req.path, body: req.body });
 *
 * Status mapping (G5 evolution over the G2 endpoint):
 * - 400: malformed body / missing prompt.
 * - 200: successful generation AND partial-salvage recoveries (diagnostic
 *   cards ride inside the document).
 * - 500/503 (emergencyStatus): TOTAL generation failure — the emergency
 *   fallback document rides in the payload.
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

  /**
   * Handles the parsed body of POST /api/canvas/generate. 200 for success
   * and partial-salvage recoveries; the emergency status for total failures
   * (the emergency fallback document rides in the payload).
   */
  public async handleGenerate(body: unknown): Promise<CanvasRouteResponse> {
    const response = await this.endpoint.handle(body);
    if (response.status === 200 && response.body.ok === false) {
      // Total generation failure: server-side condition, not a client error.
      return { status: this.emergencyStatus, body: response.body };
    }
    return response;
  }

  /**
   * Transport-agnostic dispatch. Returns null when the route is not ours
   * (the server tries the next handler); 405 when the path is ours but the
   * method is not POST.
   */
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
