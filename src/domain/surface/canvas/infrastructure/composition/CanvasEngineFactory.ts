/**
 * CanvasEngineFactory — Marco G3 composition factory: assembles the
 * prompt-to-canvas engine with the default LLM adapter (or a caller-supplied
 * provider for tests and custom providers) and exposes the service plus the
 * Studio route handler ready for gateway mounting.
 */

import { CanvasPromptGenerationService } from '../../application/services/CanvasPromptGenerationService.js';
import type { ICanvasGenerationProviderPort } from '../../domain/ICanvasGenerationProviderPort.js';
import {
  LlmCanvasGenerationAdapter,
  type LlmChatClient,
} from '../adapters/LlmCanvasGenerationAdapter.js';
import {
  CanvasGenerateEndpoint,
  type CanvasGenerateEndpointDeps,
} from '../http/CanvasGenerateEndpoint.js';

export interface CanvasEngineFactoryOptions {
  /** Canonical model execution client (any ILlmProvider-shaped chat client). */
  client: LlmChatClient;
  /** Optional provider hint surfaced in the system message. */
  modelHint?: string;
  /** Optional deterministic id factory for canvas/node ids. */
  idFactory?: (prefix: string) => string;
  /** Optional provider override (tests, canned fixtures, custom engines). */
  provider?: ICanvasGenerationProviderPort;
}

export interface CanvasEngine {
  service: CanvasPromptGenerationService;
  /** Route handler for POST /api/canvas/generate (Studio RPC channel). */
  generateEndpoint: CanvasGenerateEndpoint;
  provider: ICanvasGenerationProviderPort;
}

export function createCanvasEngine(options: CanvasEngineFactoryOptions): CanvasEngine {
  const provider: ICanvasGenerationProviderPort =
    options.provider ?? new LlmCanvasGenerationAdapter({
      client: options.client,
      ...(options.modelHint !== undefined ? { modelHint: options.modelHint } : {}),
    });
  const service = new CanvasPromptGenerationService({
    provider,
    ...(options.idFactory !== undefined ? { idFactory: options.idFactory } : {}),
  });
  const generateEndpoint = new CanvasGenerateEndpoint({
    service,
  } satisfies CanvasGenerateEndpointDeps);
  return { service, generateEndpoint, provider };
}
