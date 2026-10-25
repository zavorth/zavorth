import type { CanvasPreviewServer } from '../CanvasPreviewServer.js';
import type {
  PreviewRuntimeAdapter,
  PreviewRuntimeHandle,
  PreviewRuntimeStartInput,
} from '../../domain/ecosystem/application/contracts/PreviewRuntimeContract.js';

/**
 * Tier-1 preview runtime: serves the registered canvas session from the
 * shared static preview server, which already provides attempt and variant
 * routing plus SSE hot patches (canvas:patch).
 *
 * The preview server is a shared, TTL-managed singleton: handle teardown
 * only detaches this handle, because tearing the server down would evict
 * every unrelated live session. Session expiry stays the server's own
 * responsibility.
 */
export class StaticHtmlRuntime implements PreviewRuntimeAdapter {
  public readonly kind = 'static-html' as const;

  public constructor(private readonly server: CanvasPreviewServer) {}

  public async start(input: PreviewRuntimeStartInput): Promise<PreviewRuntimeHandle> {
    const sessionUrl = await this.server.registerSession(input.session);
    return {
      kind: this.kind,
      url: sessionUrl,
      // The SSE events channel is optional in the preview contract:
      // structural fakes of the shared server may predate the events API.
      eventsUrl: this.server.getEventsUrl?.(input.session.sessionId) ?? null,
      stop: async () => {
        // Shared server: intentional no-op, documented above.
      },
    };
  }
}
